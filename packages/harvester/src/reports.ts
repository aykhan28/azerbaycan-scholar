import { normalizeDoi } from '@azerbaycan-scholar/normalize';
import type { HarvestRecord, Source, SourceApi, Store } from '@azerbaycan-scholar/store';
import { totalKey } from './crossref.ts';

type Row = Record<string, string | number>;

export interface Report {
  rows: Row[];
  /** Totals and problems, for the terminal. */
  lines: string[];
}

function sum(rows: Row[], column: string): number {
  return rows.reduce((total, row) => total + Number(row[column]), 0);
}

function percent(part: number, whole: number): string {
  return whole === 0 ? '0%' : `${((100 * part) / whole).toFixed(1)}%`;
}

async function lastRun(store: Store, sourceId: string, api: SourceApi) {
  return (await store.listHarvestRuns(sourceId)).findLast((run) => run.api === api);
}

async function* harvestRecords(
  store: Store,
  sourceId: string,
  sourceApi: SourceApi,
): AsyncGenerator<HarvestRecord> {
  const limit = 500;
  let afterId: string | undefined;
  for (;;) {
    const records = await store.listHarvestRecords({ sourceId, sourceApi, afterId, limit });
    yield* records;
    if (records.length < limit) return;
    afterId = records.at(-1)?.id;
  }
}

export async function openAlexReport(store: Store, sources: Source[]): Promise<Report> {
  const rows: Row[] = [];
  for (const source of sources) {
    const run = await lastRun(store, source.id, 'openalex');
    const current = await store.getSource(source.id);
    rows.push({
      id: source.id,
      name: source.nameOriginal,
      harvest_method: source.harvestMethod,
      openalex_source_id: current?.openalexSourceId ?? '',
      status: run?.status ?? 'not started',
      works_in_openalex: run?.counts.expected ?? '',
      works_stored: await store.countHarvestRecords({
        sourceId: source.id,
        sourceApi: 'openalex',
      }),
      tagged_az: run?.counts.taggedAz ?? '',
      error: run?.error ?? '',
    });
  }
  const lines = [
    `Stored for these sources: ${sum(rows, 'works_stored')} works, ` +
      `${sum(rows, 'tagged_az')} tagged az by OpenAlex`,
  ];
  for (const row of rows) {
    if (row.status === 'succeeded' && Number(row.works_stored) < Number(row.works_in_openalex)) {
      lines.push(`Incomplete: ${row.id} has ${row.works_stored} of ${row.works_in_openalex}`);
    }
  }
  return { rows, lines };
}

interface CrossrefPayload {
  abstract?: string;
  accepted?: unknown;
  assertion?: { name?: string; label?: string }[];
}

/** Whether the record states this date, as an assertion of the publisher or a field of its own. */
function statesDate(payload: CrossrefPayload, kind: 'received' | 'accepted'): boolean {
  if (kind === 'accepted' && payload.accepted !== undefined) return true;
  return (payload.assertion ?? []).some(({ name, label }) =>
    `${name ?? ''} ${label ?? ''}`.toLowerCase().includes(kind),
  );
}

/** What Crossref has for each source, compared by DOI with what OpenAlex has. */
export async function crossrefReport(store: Store, sources: Source[]): Promise<Report> {
  const rows: Row[] = [];
  const lines: string[] = [];
  for (const source of sources) {
    const run = await lastRun(store, source.id, 'crossref');
    // Some works are registered twice, with and without a final dot in the DOI. They are one work
    // in the comparison, but two records.
    let stored = 0;
    const crossref = new Set<string>();
    const found = { abstract: 0, received: 0, accepted: 0 };
    for await (const record of harvestRecords(store, source.id, 'crossref')) {
      stored++;
      crossref.add(normalizeDoi(record.externalId) ?? record.externalId);
      const payload = record.payload as CrossrefPayload;
      if (payload.abstract) found.abstract++;
      if (statesDate(payload, 'received')) found.received++;
      if (statesDate(payload, 'accepted')) found.accepted++;
    }

    const openalex = new Set<string>();
    let withoutDoi = 0;
    for await (const record of harvestRecords(store, source.id, 'openalex')) {
      const { doi } = record.payload as { doi?: string | null };
      const normalized = doi ? normalizeDoi(doi) : null;
      if (normalized === null) withoutDoi++;
      else openalex.add(normalized);
    }

    const both = [...crossref].filter((doi) => openalex.has(doi)).length;
    const totals = source.issns.map((issn) => [issn, run?.counts[totalKey(issn)]] as const);
    const unknown = totals.filter(([, total]) => total === 0).map(([issn]) => issn);
    const largest = Math.max(0, ...totals.map(([, total]) => total ?? 0));
    rows.push({
      id: source.id,
      name: source.nameOriginal,
      status: run?.status ?? 'not started',
      works_per_issn: totals.map(([issn, total]) => `${issn}: ${total ?? '?'}`).join('; '),
      crossref_records: stored,
      crossref_works: crossref.size,
      openalex_works: openalex.size + withoutDoi,
      in_both: both,
      only_crossref: crossref.size - both,
      only_openalex: openalex.size - both,
      openalex_without_doi: withoutDoi,
      with_abstract: found.abstract,
      with_received_date: found.received,
      with_accepted_date: found.accepted,
      issns_without_works: unknown.join('; '),
      error: run?.error ?? '',
    });

    if (run?.status !== 'succeeded') continue;
    if (largest === 0) lines.push(`No works in Crossref: ${source.id} (${unknown.join(', ')})`);
    else if (unknown.length > 0) {
      lines.push(`ISSN without works: ${source.id} (${unknown.join(', ')})`);
    }
    // Equal totals that also equal the number of stored works mean the same works.
    if (totals.some(([, total]) => total && total !== stored)) {
      const list = totals.map(([issn, total]) => `${issn}: ${total}`).join(', ');
      lines.push(`ISSNs return different works: ${source.id} (${list}; stored ${stored})`);
    }
    if (stored < largest) {
      lines.push(`Incomplete: ${source.id} has ${stored} of ${largest}`);
    }
  }

  const works = sum(rows, 'crossref_works');
  const share = (column: string) => `${sum(rows, column)} (${percent(sum(rows, column), works)})`;
  lines.unshift(
    `Crossref: ${works} works, ${share('with_abstract')} with abstract, ` +
      `${share('with_received_date')} with received date, ` +
      `${share('with_accepted_date')} with accepted date`,
    `By DOI: ${sum(rows, 'in_both')} in both, ${sum(rows, 'only_crossref')} only in Crossref, ` +
      `${sum(rows, 'only_openalex')} only in OpenAlex; ` +
      `${sum(rows, 'openalex_without_doi')} OpenAlex works have no DOI`,
  );
  return { rows, lines };
}
