import { isValidIssn } from '@azerbaycan-scholar/normalize';
import type { SourceInput } from '@azerbaycan-scholar/store';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { z } from 'zod';

const LIST_SEPARATOR = '; ';

const text = z.string().trim().min(1);
const optionalText = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value));
const list = z.string().transform((value) =>
  value
    .split(';')
    .map((item) => item.trim())
    .filter((item) => item !== ''),
);
const boolean = z.enum(['true', 'false']).transform((value) => value === 'true');

const rowSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  type: z.enum(['journal', 'conference', 'repository']),
  name_original: text,
  name_latin: optionalText,
  publisher: optionalText,
  country: optionalText.pipe(
    z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable(),
  ),
  issns: list.pipe(z.array(z.string().refine(isValidIssn, 'Invalid ISSN'))),
  doi_prefix: optionalText.pipe(
    z
      .string()
      .regex(/^10\.\d{4,9}$/)
      .nullable(),
  ),
  openalex_source_id: optionalText,
  homepage_url: optionalText.pipe(z.url({ protocol: /^https?$/ }).nullable()),
  platform: z.enum(['ojs', 'own_site', 'unknown']),
  oai_endpoint: optionalText.pipe(z.url({ protocol: /^https?$/ }).nullable()),
  aak_recognized: boolean,
  aak_fields: list,
  harvest_method: z.enum(['openalex_crossref', 'oai_pmh', 'manual']),
  active: boolean,
  notes: optionalText,
});

type SourceCsvRow = Record<keyof z.input<typeof rowSchema>, string>;

/** Parses data/sources.csv. Throws with the line and column of every invalid value. */
export function parseSourcesCsv(csv: string): SourceInput[] {
  const rows: { record: unknown; info: { lines: number } }[] = parse(csv, {
    bom: true,
    columns: true,
    info: true,
    skip_empty_lines: true,
  });
  const problems: string[] = [];
  const lineOfId = new Map<string, number>();
  const sources: SourceInput[] = [];

  for (const { record, info } of rows) {
    const result = rowSchema.safeParse(record);
    if (!result.success) {
      for (const issue of result.error.issues) {
        problems.push(`line ${info.lines}, ${issue.path.join('.')}: ${issue.message}`);
      }
      continue;
    }
    const row = result.data;
    const firstLine = lineOfId.get(row.id);
    if (firstLine !== undefined) {
      problems.push(`line ${info.lines}, id: "${row.id}" is already used on line ${firstLine}`);
    }
    lineOfId.set(row.id, info.lines);
    sources.push({
      id: row.id,
      type: row.type,
      nameOriginal: row.name_original,
      nameLatin: row.name_latin,
      publisher: row.publisher,
      country: row.country,
      issns: row.issns,
      doiPrefix: row.doi_prefix,
      openalexSourceId: row.openalex_source_id,
      homepageUrl: row.homepage_url,
      platform: row.platform,
      oaiEndpoint: row.oai_endpoint,
      aakRecognized: row.aak_recognized,
      aakFields: row.aak_fields,
      harvestMethod: row.harvest_method,
      active: row.active,
      notes: row.notes,
    });
  }

  if (problems.length > 0) throw new Error(`Invalid sources CSV:\n${problems.join('\n')}`);
  return sources;
}

export function formatSourcesCsv(sources: SourceInput[]): string {
  const rows = sources.map((source): SourceCsvRow => ({
    id: source.id,
    type: source.type,
    name_original: source.nameOriginal,
    name_latin: source.nameLatin ?? '',
    publisher: source.publisher ?? '',
    country: source.country ?? '',
    issns: source.issns.join(LIST_SEPARATOR),
    doi_prefix: source.doiPrefix ?? '',
    openalex_source_id: source.openalexSourceId ?? '',
    homepage_url: source.homepageUrl ?? '',
    platform: source.platform,
    oai_endpoint: source.oaiEndpoint ?? '',
    aak_recognized: String(source.aakRecognized),
    aak_fields: source.aakFields.join(LIST_SEPARATOR),
    harvest_method: source.harvestMethod,
    active: String(source.active),
    notes: source.notes ?? '',
  }));
  return stringify(rows, { header: true, columns: Object.keys(rowSchema.shape) });
}
