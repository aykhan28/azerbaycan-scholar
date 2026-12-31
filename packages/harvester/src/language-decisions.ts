import { normalizeDoi } from '@azerbaycan-scholar/normalize';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';

const decisionSchema = z.strictObject({
  doi_or_record_id: z.string().trim().min(1),
  decision: z.enum(['az', 'not_az']),
  date: z.iso.date(),
});

export type LanguageDecision = 'az' | 'not_az';

/**
 * Parses data/decisions/language-review.csv. Keys are normalized DOIs, or harvest record ids
 * ("openalex:W1") for works without a DOI. These decisions win over the language detector.
 */
export function parseLanguageDecisions(csv: string): Map<string, LanguageDecision> {
  const records: unknown[] = parse(csv, { bom: true, columns: true, skip_empty_lines: true });
  const decisions = new Map<string, LanguageDecision>();
  for (const { doi_or_record_id: id, decision } of z.array(decisionSchema).parse(records)) {
    const key = normalizeDoi(id) ?? id;
    if (decisions.has(key)) throw new Error(`Language decision for "${id}" is given twice`);
    decisions.set(key, decision);
  }
  return decisions;
}
