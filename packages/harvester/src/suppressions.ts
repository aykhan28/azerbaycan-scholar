import { normalizeDoi } from '@azerbaycan-scholar/normalize';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { z } from 'zod';

const suppressionSchema = z.strictObject({
  doi_or_id: z.string().trim().min(1),
  reason: z.string().trim().min(1),
  date: z.iso.date(),
});

export interface SuppressionRow {
  doi_or_id: string;
  reason: string;
  date: string;
}

const COLUMNS: (keyof SuppressionRow)[] = ['doi_or_id', 'reason', 'date'];

/** Normalizes a DOI (including full doi.org URLs) or keeps a trimmed work id as-is. */
export function normalizeSuppressionKey(value: string): string {
  const trimmed = value.trim();
  if (trimmed === '') throw new Error('Target DOI or work id must not be empty');
  return normalizeDoi(trimmed) ?? trimmed;
}

/** Parses data/decisions/suppressed.csv into validated rows with normalized keys. */
export function parseSuppressionRows(csv: string): SuppressionRow[] {
  const records: unknown[] = parse(csv, { bom: true, columns: true, skip_empty_lines: true });
  const rows: SuppressionRow[] = [];
  const seen = new Set<string>();
  for (const { doi_or_id: id, reason, date } of z.array(suppressionSchema).parse(records)) {
    const key = normalizeSuppressionKey(id);
    if (seen.has(key)) throw new Error(`"${id}" is suppressed twice`);
    seen.add(key);
    rows.push({ doi_or_id: key, reason, date });
  }
  return rows;
}

/** Parses data/decisions/suppressed.csv: reasons by normalized DOI or by work id. */
export function parseSuppressions(csv: string): Map<string, string> {
  return new Map(parseSuppressionRows(csv).map(({ doi_or_id: id, reason }) => [id, reason]));
}

/** Serializes suppression rows back to CSV with a trailing newline. */
export function formatSuppressions(rows: SuppressionRow[]): string {
  return stringify(rows, { header: true, columns: COLUMNS });
}
