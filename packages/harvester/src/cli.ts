import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '@azerbaycan-scholar/store';
import { landingLanguageCommand } from './landing-command.ts';
import { normalizeCommand } from './normalize-command.ts';
import { runCommand } from './run-command.ts';
import { parseSourcesCsv } from './sources-csv.ts';
import { syncSources } from './sync-sources.ts';

const SOURCES_CSV = join(import.meta.dirname, '../../../data/sources.csv');

async function sourcesSync(): Promise<void> {
  const sources = parseSourcesCsv(readFileSync(SOURCES_CSV, 'utf8'));
  const store = await openStore();
  try {
    const report = await syncSources(store, sources);
    console.log(
      `Sources: ${report.inserted} inserted, ${report.updated} updated, ${report.unchanged} unchanged`,
    );
    if (report.notInCsv.length > 0) {
      console.log(`In the store but not in the CSV, left untouched (${report.notInCsv.length}):`);
      for (const id of report.notInCsv) console.log(`  ${id}`);
    }
  } finally {
    await store.close();
  }
}

const commands: Record<string, (args: string[]) => Promise<void>> = {
  run: runCommand,
  normalize: normalizeCommand,
  'landing-lang': landingLanguageCommand,
  'sources:sync': sourcesSync,
};

const name = process.argv[2] ?? '';
const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
if (command) {
  try {
    await command(process.argv.slice(3));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
} else {
  console.error(`Usage: pnpm harvest <command>\nCommands: ${Object.keys(commands).join(', ')}`);
  process.exitCode = 1;
}
