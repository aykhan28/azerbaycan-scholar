import { normalizeDoi } from '@azerbaycan-scholar/normalize';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';

const suppressionSchema = z.strictObject({
  doi_or_id: z.string().trim().min(1),
  reason: z.string().trim().min(1),
  date: z.iso.date(),
});

/** Parses data/decisions/suppressed.csv: reasons by normalized DOI or by work id. */
export function parseSuppressions(csv: string): Map<string, string> {
  const records: unknown[] = parse(csv, { bom: true, columns: true, skip_empty_lines: true });
  const suppressions = new Map<string, string>();
  for (const { doi_or_id: id, reason } of z.array(suppressionSchema).parse(records)) {
    const key = normalizeDoi(id) ?? id;
    if (suppressions.has(key)) throw new Error(`"${id}" is suppressed twice`);
    suppressions.set(key, reason);
  }
  return suppressions;
}
