// Builds data/sources.csv from the inventory workbook, keeping the ids already in the CSV,
// and applies the manual corrections in data/sources.overrides.csv.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stringify } from 'csv-stringify/sync';
import { parseSourceOverrides } from '../packages/harvester/src/source-overrides.ts';
import { formatSourcesCsv, parseSourcesCsv } from '../packages/harvester/src/sources-csv.ts';
import { buildSources, type Issue } from './inventory.ts';
import { readInventory } from './read-inventory.ts';

const DATA = join(import.meta.dirname, '../data');
const SOURCES_CSV = join(DATA, 'sources.csv');
const OVERRIDES_CSV = join(DATA, 'sources.overrides.csv');
const REPORT_CSV = join(DATA, 'build/sources-report.csv');
const MAX_PRINTED = 20;

const existing = existsSync(SOURCES_CSV) ? parseSourcesCsv(readFileSync(SOURCES_CSV, 'utf8')) : [];
const overrides = parseSourceOverrides(readFileSync(OVERRIDES_CSV, 'utf8'));
const { sources, issues } = buildSources(await readInventory(), existing, overrides);

const csv = formatSourcesCsv(sources);
parseSourcesCsv(csv); // Refuse to write a file that sources:sync would reject.
writeFileSync(SOURCES_CSV, csv);

mkdirSync(join(DATA, 'build'), { recursive: true });
writeFileSync(
  REPORT_CSV,
  stringify(issues, { header: true, columns: ['type', 'location', 'id', 'name', 'detail'] }),
);

function countBy<T>(items: T[], keyOf: (item: T) => string): string {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => `${key} ${count}`)
    .join(', ');
}

const existingIds = new Set(existing.map((source) => source.id));
console.log(
  `${sources.length} sources, ${sources.filter(({ id }) => !existingIds.has(id)).length} new`,
);
console.log(`Harvest method: ${countBy(sources, (source) => source.harvestMethod)}`);
console.log(`Country: ${countBy(sources, (source) => source.country ?? 'unknown')}`);

const byType = new Map<string, Issue[]>();
for (const issue of issues) byType.set(issue.type, [...(byType.get(issue.type) ?? []), issue]);
console.log(`\n${issues.length} report entries, all in data/build/sources-report.csv`);
for (const [type, group] of byType) {
  console.log(`\n${type}: ${group.length}`);
  for (const issue of group.slice(0, MAX_PRINTED)) {
    console.log(`  ${issue.location} [${issue.id}] ${issue.detail}`);
  }
  if (group.length > MAX_PRINTED) console.log(`  ... ${group.length - MAX_PRINTED} more`);
}
