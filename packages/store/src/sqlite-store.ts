import { randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Database } from 'better-sqlite3';
import { normalizeDoi } from '@azerbaycan-scholar/normalize';
import { WorkIdConflictError } from './errors.ts';
import type {
  HarvestRecord,
  HarvestRecordInput,
  HarvestRun,
  HarvestRunResult,
  LanguageReview,
  ListHarvestRecordsOptions,
  ListWorksOptions,
  Source,
  RecordOrigin,
  SourceApi,
  SourceInput,
  Store,
  UpsertWorkResult,
  VisibilityOptions,
  ReplaceWorksResult,
  Work,
  WorkAuthor,
  WorkEntry,
  WorkFilter,
  WorkInput,
} from './types.ts';
import { workId, workIdKey } from './work-id.ts';

type Value = string | number | Buffer | null;
type Row = Record<string, Value>;

/** How a property is stored: as is, as JSON text, as gzip-compressed JSON, or as 0/1. */
type Codec = 'plain' | 'json' | 'gzip-json' | 'boolean';
type Columns<T> = { [K in keyof T]-?: [column: string, codec: Codec] };

const SOURCE_COLUMNS: Columns<SourceInput> = {
  id: ['id', 'plain'],
  type: ['type', 'plain'],
  nameOriginal: ['name_original', 'plain'],
  nameLatin: ['name_latin', 'plain'],
  publisher: ['publisher', 'plain'],
  country: ['country', 'plain'],
  issns: ['issns', 'json'],
  doiPrefix: ['doi_prefix', 'plain'],
  openalexSourceId: ['openalex_source_id', 'plain'],
  homepageUrl: ['homepage_url', 'plain'],
  platform: ['platform', 'plain'],
  oaiEndpoint: ['oai_endpoint', 'plain'],
  aakRecognized: ['aak_recognized', 'boolean'],
  aakFields: ['aak_fields', 'json'],
  harvestMethod: ['harvest_method', 'plain'],
  active: ['active', 'boolean'],
  notes: ['notes', 'plain'],
};

const WORK_INPUT_COLUMNS: Columns<Omit<WorkInput, 'authors'>> = {
  doi: ['doi', 'plain'],
  doiAlt: ['doi_alt', 'json'],
  openalexId: ['openalex_id', 'plain'],
  sourceId: ['source_id', 'plain'],
  title: ['title', 'plain'],
  titleAlt: ['title_alt', 'json'],
  abstract: ['abstract', 'plain'],
  abstractAlt: ['abstract_alt', 'json'],
  abstractSource: ['abstract_source', 'plain'],
  languageConfidence: ['language_confidence', 'plain'],
  languageSource: ['language_source', 'plain'],
  dateReceived: ['date_received', 'plain'],
  dateAccepted: ['date_accepted', 'plain'],
  datePublishedOnline: ['date_published_online', 'plain'],
  datePublishedPrint: ['date_published_print', 'plain'],
  pubYear: ['pub_year', 'plain'],
  volume: ['volume', 'plain'],
  issue: ['issue', 'plain'],
  pages: ['pages', 'plain'],
  articleNumber: ['article_number', 'plain'],
  landingUrl: ['landing_url', 'plain'],
  license: ['license', 'plain'],
  keywords: ['keywords', 'json'],
  type: ['type', 'plain'],
};

const WORK_COLUMNS: Columns<Omit<Work, 'authors'>> = {
  id: ['id', 'plain'],
  ...WORK_INPUT_COLUMNS,
  language: ['language', 'plain'],
  suppressed: ['suppressed', 'boolean'],
  suppressedReason: ['suppressed_reason', 'plain'],
  createdAt: ['created_at', 'plain'],
  updatedAt: ['updated_at', 'plain'],
};

const AUTHOR_COLUMNS: Columns<WorkAuthor> = {
  name: ['name', 'plain'],
  nameRaw: ['name_raw', 'plain'],
  nameSplit: ['name_split', 'boolean'],
  given: ['given', 'plain'],
  family: ['family', 'plain'],
  nameLatin: ['name_latin', 'plain'],
  orcid: ['orcid', 'plain'],
  affiliationRaw: ['affiliation_raw', 'plain'],
};

const HARVEST_RECORD_COLUMNS: Columns<HarvestRecord> = {
  id: ['id', 'plain'],
  sourceApi: ['source_api', 'plain'],
  externalId: ['external_id', 'plain'],
  sourceId: ['source_id', 'plain'],
  payload: ['payload', 'gzip-json'],
  fetchedAt: ['fetched_at', 'plain'],
};

const HARVEST_RUN_COLUMNS: Columns<HarvestRun> = {
  id: ['id', 'plain'],
  sourceId: ['source_id', 'plain'],
  api: ['api', 'plain'],
  startedAt: ['started_at', 'plain'],
  finishedAt: ['finished_at', 'plain'],
  status: ['status', 'plain'],
  counts: ['counts', 'json'],
  error: ['error', 'plain'],
  cursor: ['cursor', 'plain'],
};

const LANGUAGE_REVIEW_COLUMNS: Columns<LanguageReview> = {
  harvestRecordId: ['harvest_record_id', 'plain'],
  guess: ['guess', 'plain'],
  confidence: ['confidence', 'plain'],
  decision: ['decision', 'plain'],
};

function entries<T>(columns: Columns<T>): [keyof T, string, Codec][] {
  return (Object.keys(columns) as (keyof T)[]).map((key) => [key, ...columns[key]]);
}

function toRow<T>(columns: Columns<T>, value: T): Row {
  const row: Row = {};
  for (const [key, column, codec] of entries(columns)) {
    const field = value[key];
    if (codec === 'json') row[column] = JSON.stringify(field);
    else if (codec === 'gzip-json') row[column] = gzipSync(JSON.stringify(field));
    else if (codec === 'boolean') row[column] = field ? 1 : 0;
    else row[column] = field as Value;
  }
  return row;
}

function fromRow<T>(columns: Columns<T>, row: Row): T {
  const value: Partial<Record<keyof T, unknown>> = {};
  for (const [key, column, codec] of entries(columns)) {
    const field = row[column];
    if (codec === 'json') value[key] = JSON.parse(field as string);
    else if (codec === 'gzip-json') {
      value[key] = JSON.parse(gunzipSync(field as Buffer).toString('utf8'));
    } else if (codec === 'boolean') value[key] = field === 1;
    else value[key] = field;
  }
  return value as T;
}

function insertSql(table: string, columns: string[]): string {
  const parameters = columns.map((column) => `@${column}`);
  return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${parameters.join(', ')})`;
}

function assignments(columns: string[]): string {
  return columns.map((column) => `${column} = excluded.${column}`).join(', ');
}

function sameValues(row: Row, existing: Row): boolean {
  return Object.keys(row).every((column) => row[column] === existing[column]);
}

function workConditions(filter: WorkFilter): { where: string; parameters: Row } {
  const conditions: string[] = [];
  const parameters: Row = {};
  if (!filter.includeHidden) conditions.push('suppressed = 0', 'landing_url IS NOT NULL');
  if (filter.sourceId !== undefined) {
    conditions.push('source_id = @source_id');
    parameters.source_id = filter.sourceId;
  }
  if (filter.yearFrom !== undefined) {
    conditions.push('pub_year >= @year_from');
    parameters.year_from = filter.yearFrom;
  }
  if (filter.yearTo !== undefined) {
    conditions.push('pub_year <= @year_to');
    parameters.year_to = filter.yearTo;
  }
  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    parameters,
  };
}

/** Wraps an open, migrated database. The driver is synchronous; the interface is not. */
export function createSqliteStore(db: Database): Store {
  db.pragma('foreign_keys = ON');

  const sourceColumns = entries(SOURCE_COLUMNS).map(([, column]) => column);
  const workInputColumns = entries(WORK_INPUT_COLUMNS).map(([, column]) => column);
  const authorColumns = entries(AUTHOR_COLUMNS).map(([, column]) => column);

  const statements = {
    getSource: db.prepare<[string], Row>('SELECT * FROM sources WHERE id = ?'),
    listSources: db.prepare<[], Row>('SELECT * FROM sources ORDER BY id'),
    upsertSource: db.prepare<[Row]>(
      `${insertSql('sources', sourceColumns)}
       ON CONFLICT (id) DO UPDATE SET
         ${assignments(sourceColumns.filter((c) => c !== 'id' && c !== 'openalex_source_id'))},
         openalex_source_id = COALESCE(excluded.openalex_source_id, sources.openalex_source_id)`,
    ),
    setOpenalexSourceId: db.prepare<[Row]>(
      'UPDATE sources SET openalex_source_id = @openalex_source_id WHERE id = @id',
    ),
    getWork: db.prepare<[string], Row>('SELECT * FROM works WHERE id = ?'),
    upsertWork: db.prepare<[Row]>(
      `${insertSql('works', ['id', ...workInputColumns, 'created_at', 'updated_at'])}
       ON CONFLICT (id) DO UPDATE SET ${assignments([...workInputColumns, 'updated_at'])}`,
    ),
    listWorkIds: db.prepare<[], { id: string; suppressed_reason: string | null }>(
      'SELECT id, suppressed_reason FROM works',
    ),
    deleteWork: db.prepare<[string]>('DELETE FROM works WHERE id = ?'),
    suppressWork: db.prepare<[Row]>(
      'UPDATE works SET suppressed = @suppressed, suppressed_reason = @reason WHERE id = @id',
    ),
    listAuthors: db.prepare<[string], Row>(
      'SELECT * FROM work_authors WHERE work_id = ? ORDER BY position',
    ),
    deleteAuthors: db.prepare<[string]>('DELETE FROM work_authors WHERE work_id = ?'),
    insertAuthor: db.prepare<[Row]>(
      insertSql('work_authors', ['work_id', 'position', ...authorColumns]),
    ),
    saveHarvestRecord: db.prepare<[Row]>(
      `${insertSql(
        'harvest_records',
        entries(HARVEST_RECORD_COLUMNS).map(([, column]) => column),
      )}
       ON CONFLICT (id) DO UPDATE SET ${assignments(['source_id', 'payload', 'fetched_at'])}`,
    ),
    startHarvestRun: db.prepare<[Row]>(
      insertSql('harvest_runs', ['id', 'source_id', 'api', 'started_at', 'status']),
    ),
    getHarvestRun: db.prepare<[string], Row>('SELECT * FROM harvest_runs WHERE id = ?'),
    finishHarvestRun: db.prepare<[Row]>(
      `UPDATE harvest_runs
       SET finished_at = @finished_at, status = @status, counts = @counts, error = @error,
         cursor = CASE WHEN @status = 'succeeded' THEN NULL ELSE cursor END
       WHERE id = @id`,
    ),
    countHarvestRecords: db.prepare<[Row], { count: number }>(
      `SELECT COUNT(*) AS count FROM harvest_records
       WHERE source_id = @source_id AND source_api = @source_api`,
    ),
    saveHarvestProgress: db.prepare<[Row]>(
      `UPDATE harvest_runs SET cursor = @cursor, counts = @counts
       WHERE id = @id AND status = 'running'`,
    ),
    resumeHarvestRun: db.prepare<[Row]>(
      `UPDATE harvest_runs SET status = 'running', finished_at = NULL, error = NULL
       WHERE id = @id AND status <> 'succeeded'`,
    ),
    markHarvested: db.prepare<[Row]>(
      'UPDATE sources SET last_harvested_at = @finished_at WHERE id = @source_id',
    ),
    listHarvestRuns: db.prepare<[string], Row>(
      'SELECT * FROM harvest_runs WHERE source_id = ? ORDER BY started_at, id',
    ),
    upsertLanguageReview: db.prepare<[Row]>(
      `${insertSql(
        'language_review',
        entries(LANGUAGE_REVIEW_COLUMNS).map(([, column]) => column),
      )}
       ON CONFLICT (harvest_record_id) DO UPDATE
       SET ${assignments(['guess', 'confidence', 'decision'])}`,
    ),
  };

  const sourceFromRow = (row: Row): Source => ({
    ...fromRow(SOURCE_COLUMNS, row),
    lastHarvestedAt: row.last_harvested_at as string | null,
  });

  const workFromRow = (row: Row): Work => ({
    ...fromRow(WORK_COLUMNS, row),
    authors: statements.listAuthors
      .all(row.id as string)
      .map((author) => fromRow(AUTHOR_COLUMNS, author)),
  });

  const upsertWork = db.transaction((input: WorkInput): UpsertWorkResult => {
    const id = workId(input);
    const key = workIdKey(input);
    const doi = input.doi === null ? null : normalizeDoi(input.doi);
    const row = toRow(WORK_INPUT_COLUMNS, { ...input, doi });
    const authors = input.authors.map((author) => toRow(AUTHOR_COLUMNS, author));

    const existing = statements.getWork.get(id);
    if (existing) {
      const existingKey = workIdKey(fromRow(WORK_COLUMNS, existing));
      if (existingKey !== key) throw new WorkIdConflictError(id, existingKey, key);

      const existingAuthors = statements.listAuthors.all(id);
      const unchanged =
        sameValues(row, existing) &&
        authors.length === existingAuthors.length &&
        authors.every((author, index) => sameValues(author, existingAuthors[index] ?? {}));
      if (unchanged) return { id, outcome: 'unchanged' };
    }

    const now = new Date().toISOString();
    statements.upsertWork.run({ ...row, id, created_at: now, updated_at: now });
    statements.deleteAuthors.run(id);
    authors.forEach((author, index) => {
      statements.insertAuthor.run({ ...author, work_id: id, position: index + 1 });
    });
    return { id, outcome: existing ? 'updated' : 'inserted' };
  });

  const replaceWorks = db.transaction((entries: WorkEntry[]): ReplaceWorksResult => {
    const wanted = new Set(entries.map(({ work }) => workId(work)));
    const stored = new Map(statements.listWorkIds.all().map((row) => [row.id, row]));
    const result = { inserted: 0, updated: 0, unchanged: 0, deleted: 0 };
    for (const id of stored.keys()) {
      if (wanted.has(id)) continue;
      statements.deleteWork.run(id);
      result.deleted++;
    }
    if (wanted.size !== entries.length) {
      const seen = new Set<string>();
      const twice = entries.find(({ work }) => seen.size === seen.add(workId(work)).size);
      throw new Error(`Two works have the id of "${twice?.work.title}"`);
    }
    for (const { work, suppressedReason: reason } of entries) {
      const { id, outcome } = upsertWork(work);
      result[outcome]++;
      if ((stored.get(id)?.suppressed_reason ?? null) !== reason) {
        statements.suppressWork.run({ id, suppressed: reason === null ? 0 : 1, reason });
      }
    }
    return result;
  });

  const replaceLanguageReviews = db.transaction((reviews: LanguageReview[]) => {
    db.prepare('DELETE FROM language_review').run();
    for (const review of reviews) {
      statements.upsertLanguageReview.run(toRow(LANGUAGE_REVIEW_COLUMNS, review));
    }
  });

  const saveHarvestRecords = db.transaction((records: HarvestRecordInput[]) => {
    const fetchedAt = new Date().toISOString();
    for (const record of records) {
      const id = `${record.sourceApi}:${record.externalId}`;
      statements.saveHarvestRecord.run(toRow(HARVEST_RECORD_COLUMNS, { ...record, id, fetchedAt }));
    }
  });

  const saveHarvestPage = db.transaction(
    (
      id: string,
      records: HarvestRecordInput[],
      progress: { cursor: string | null; counts: Record<string, number> },
    ) => {
      saveHarvestRecords(records);
      const { changes } = statements.saveHarvestProgress.run({
        id,
        cursor: progress.cursor,
        counts: JSON.stringify(progress.counts),
      });
      if (changes === 0) throw new Error(`No running harvest run: ${id}`);
    },
  );

  const finishHarvestRun = db.transaction((id: string, result: HarvestRunResult) => {
    const run = statements.getHarvestRun.get(id);
    if (!run) throw new Error(`Unknown harvest run: ${id}`);
    const finishedAt = new Date().toISOString();
    statements.finishHarvestRun.run({
      id,
      finished_at: finishedAt,
      status: result.status,
      counts: JSON.stringify(result.counts),
      error: result.status === 'failed' ? result.error : null,
    });
    if (result.status === 'succeeded') {
      statements.markHarvested.run({
        finished_at: finishedAt,
        source_id: run.source_id as string,
      });
    }
  });

  return {
    async getSource(id: string) {
      const row = statements.getSource.get(id);
      return row ? sourceFromRow(row) : null;
    },

    async listSources() {
      return statements.listSources.all().map(sourceFromRow);
    },

    async upsertSource(source: SourceInput) {
      statements.upsertSource.run(toRow(SOURCE_COLUMNS, source));
    },

    async setOpenalexSourceId(id: string, openalexSourceId: string) {
      statements.setOpenalexSourceId.run({ id, openalex_source_id: openalexSourceId });
    },

    async getWork(id: string, options: VisibilityOptions = {}) {
      const row = statements.getWork.get(id);
      if (!row) return null;
      const work = workFromRow(row);
      const hidden = work.suppressed || work.landingUrl === null;
      return hidden && !options.includeHidden ? null : work;
    },

    async listWorks(options: ListWorksOptions = {}) {
      const { where, parameters } = workConditions(options);
      // SQLite needs a LIMIT before OFFSET, so "no limit" is the largest safe integer.
      return db
        .prepare<[Row], Row>(
          `SELECT * FROM works ${where}
           ORDER BY COALESCE(pub_year, 0) DESC, id LIMIT @limit OFFSET @offset`,
        )
        .all({
          ...parameters,
          limit: options.limit ?? Number.MAX_SAFE_INTEGER,
          offset: options.offset ?? 0,
        })
        .map(workFromRow);
    },

    async countWorks(filter: WorkFilter = {}) {
      const { where, parameters } = workConditions(filter);
      const row = db
        .prepare<[Row], { count: number }>(`SELECT COUNT(*) AS count FROM works ${where}`)
        .get(parameters);
      return row?.count ?? 0;
    },

    async upsertWork(work: WorkInput) {
      return upsertWork(work);
    },

    async replaceWorks(entries: WorkEntry[]) {
      return replaceWorks(entries);
    },

    async setWorkSuppression(id: string, reason: string | null) {
      const suppressed = reason === null ? 0 : 1;
      return statements.suppressWork.run({ id, suppressed, reason }).changes > 0;
    },

    async saveHarvestRecords(records: HarvestRecordInput[]) {
      saveHarvestRecords(records);
    },

    async listHarvestRecords(options: ListHarvestRecordsOptions) {
      const conditions = ['id > @after_id'];
      const parameters: Row = { after_id: options.afterId ?? '', limit: options.limit };
      if (options.sourceApi !== undefined) {
        // Ids start with the API, so this range spares reading the records of the others.
        parameters.after_id = options.afterId ?? `${options.sourceApi}:`;
        parameters.before_id = `${options.sourceApi};`;
        conditions.push('id < @before_id');
      }
      if (options.sourceId !== undefined) {
        conditions.push('source_id = @source_id');
        parameters.source_id = options.sourceId;
      }
      if (options.sourceApi !== undefined) {
        conditions.push('source_api = @source_api');
        parameters.source_api = options.sourceApi;
      }
      return db
        .prepare<[Row], Row>(
          `SELECT * FROM harvest_records WHERE ${conditions.join(' AND ')} ORDER BY id LIMIT @limit`,
        )
        .all(parameters)
        .map((row) => fromRow(HARVEST_RECORD_COLUMNS, row));
    },

    async countHarvestRecords({
      sourceId,
      sourceApi,
    }: {
      sourceId: string;
      sourceApi: RecordOrigin;
    }) {
      const row = statements.countHarvestRecords.get({
        source_id: sourceId,
        source_api: sourceApi,
      });
      return row?.count ?? 0;
    },

    async startHarvestRun(sourceId: string, api: SourceApi) {
      const id = randomUUID();
      statements.startHarvestRun.run({
        id,
        source_id: sourceId,
        api,
        started_at: new Date().toISOString(),
        status: 'running',
      });
      return id;
    },

    async saveHarvestPage(
      runId: string,
      records: HarvestRecordInput[],
      progress: { cursor: string | null; counts: Record<string, number> },
    ) {
      saveHarvestPage(runId, records, progress);
    },

    async resumeHarvestRun(id: string) {
      const { changes } = statements.resumeHarvestRun.run({ id });
      if (changes === 0) throw new Error(`No unfinished harvest run: ${id}`);
    },

    async finishHarvestRun(id: string, result: HarvestRunResult) {
      finishHarvestRun(id, result);
    },

    async listHarvestRuns(sourceId: string) {
      return statements.listHarvestRuns
        .all(sourceId)
        .map((row) => fromRow(HARVEST_RUN_COLUMNS, row));
    },

    async replaceLanguageReviews(reviews: LanguageReview[]) {
      replaceLanguageReviews(reviews);
    },

    async upsertLanguageReview(review: LanguageReview) {
      statements.upsertLanguageReview.run(toRow(LANGUAGE_REVIEW_COLUMNS, review));
    },

    async listLanguageReviews(options: { undecidedOnly?: boolean } = {}) {
      const where = options.undecidedOnly ? 'WHERE decision IS NULL' : '';
      return db
        .prepare<[], Row>(`SELECT * FROM language_review ${where} ORDER BY harvest_record_id`)
        .all()
        .map((row) => fromRow(LANGUAGE_REVIEW_COLUMNS, row));
    },

    async close() {
      db.close();
    },
  };
}
