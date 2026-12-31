import type { SourceInput } from '@azerbaycan-scholar/store';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { overrideSourceField, SOURCE_CSV_COLUMNS } from './sources-csv.ts';

const overrideSchema = z.strictObject({
  id: z.string().trim().min(1),
  field: z.enum(SOURCE_CSV_COLUMNS),
  value: z.string().trim(),
});

/** One manual correction. The field `id` renames a source; the others use the current id. */
export type SourceOverride = z.output<typeof overrideSchema>;

/** Parses data/sources.overrides.csv. */
export function parseSourceOverrides(csv: string): SourceOverride[] {
  const records: unknown[] = parse(csv, { bom: true, columns: true, skip_empty_lines: true });
  const overrides = z.array(overrideSchema).parse(records);
  const seen = new Set<string>();
  for (const { id, field } of overrides) {
    const key = `${id}, ${field}`;
    if (seen.has(key)) throw new Error(`Source override "${key}" is given twice`);
    seen.add(key);
  }
  return overrides;
}

/** Applies the overrides of one source, except a rename. */
export function applyFieldOverrides(source: SourceInput, overrides: SourceOverride[]): SourceInput {
  return overrides
    .filter((override) => override.id === source.id && override.field !== 'id')
    .reduce(
      (result, override) => overrideSourceField(result, override.field, override.value),
      source,
    );
}
