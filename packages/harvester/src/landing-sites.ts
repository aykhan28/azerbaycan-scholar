import { parse } from 'csv-parse/sync';
import { z } from 'zod';

const siteSchema = z.strictObject({
  site: z.string().regex(/^(?!www\.)[a-z0-9.-]+$/),
  decision: z.enum(['trusted', 'untrusted']),
  reason: z.string().trim().min(1),
  date: z.iso.date(),
});

export type SiteDecision = 'trusted' | 'untrusted';

/**
 * Parses data/decisions/landing-language-sites.csv: whether the language that a site states on
 * its article pages can be believed. A site is trusted only when the value changes from article to
 * article, or agrees with at least three works of known language and contradicts none.
 */
export function parseLandingSites(csv: string): Map<string, SiteDecision> {
  const records: unknown[] = parse(csv, { bom: true, columns: true, skip_empty_lines: true });
  const sites = new Map<string, SiteDecision>();
  for (const { site, decision } of z.array(siteSchema).parse(records)) {
    if (sites.has(site)) throw new Error(`Site "${site}" is given twice`);
    sites.set(site, decision);
  }
  return sites;
}
