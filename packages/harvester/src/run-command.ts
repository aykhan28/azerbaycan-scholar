import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { openStore, type Source, type Store } from '@azerbaycan-scholar/store';
import { stringify } from 'csv-stringify/sync';
import { createHttpClient } from './http-client.ts';
import { harvestOpenAlex, OPENALEX_URL } from './openalex.ts';

const REPOSITORY_URL = 'https://github.com/aykhan28/azerbaycan-scholar';
/** At most five requests per second. */
const MIN_INTERVAL_MS = 200;

const USAGE = 'Usage: pnpm harvest run --api openalex (--all | --source <id> ...) [--resume]';

function selectSources(sources: Source[], ids: string[], all: boolean): Source[] {
  const inOpenAlex = (source: Source) =>
    source.harvestMethod === 'openalex_crossref' || source.harvestMethod === 'openalex';
  if (all) return sources.filter((source) => source.active && inOpenAlex(source));
  return [...new Set(ids)].map((id) => {
    const source = sources.find((candidate) => candidate.id === id);
    if (!source) throw new Error(`Unknown source "${id}". Run "pnpm harvest sources:sync" first.`);
    if (!inOpenAlex(source)) {
      throw new Error(`Source "${id}" has harvest method "${source.harvestMethod}"`);
    }
    return source;
  });
}

async function writeReport(store: Store, sources: Source[], path: string): Promise<void> {
  const rows = [];
  for (const source of sources) {
    const runs = await store.listHarvestRuns(source.id);
    const run = runs.findLast(({ api }) => api === 'openalex');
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
  writeFileSync(path, stringify(rows, { header: true }));

  const stored = rows.reduce((sum, row) => sum + row.works_stored, 0);
  const az = rows.reduce((sum, row) => sum + Number(row.tagged_az), 0);
  console.log(`Stored for these sources: ${stored} works, ${az} tagged az by OpenAlex`);
  const incomplete = rows.filter(
    (row) => row.status === 'succeeded' && row.works_stored < Number(row.works_in_openalex),
  );
  for (const row of incomplete) {
    console.log(`Incomplete: ${row.id} has ${row.works_stored} of ${row.works_in_openalex}`);
  }
  console.log(`Report: ${path}`);
}

/** `pnpm harvest run`. Reads settings from the environment and from .env in the repository root. */
export async function runCommand(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      api: { type: 'string' },
      source: { type: 'string', multiple: true, default: [] },
      all: { type: 'boolean', default: false },
      resume: { type: 'boolean', default: false },
    },
  });
  const all = values.all || values.source.includes('all');
  if (values.api !== 'openalex' || (!all && values.source.length === 0)) throw new Error(USAGE);

  if (existsSync('.env')) process.loadEnvFile('.env');
  const apiKey = process.env.OPENALEX_API_KEY?.trim() || null;
  const contact = process.env.HARVESTER_CONTACT_EMAIL?.trim() || null;
  if (!apiKey) {
    console.warn(
      'Warning: OPENALEX_API_KEY is not set. The daily budget is 1,000 requests instead of ' +
        '10,000, and sources with more than 10,000 works cannot be harvested.',
    );
  }
  if (!contact) {
    console.warn('Warning: HARVESTER_CONTACT_EMAIL is not set, so requests carry no contact.');
  }

  const client = createHttpClient({
    userAgent: `AzerbaycanScholarBot/0.1 (+${REPOSITORY_URL}${contact ? `; mailto:${contact}` : ''})`,
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    minIntervalMs: MIN_INTERVAL_MS,
  });

  const store = await openStore();
  try {
    const sources = selectSources(await store.listSources(), values.source, all);
    const startedAt = Date.now();
    const summary = await harvestOpenAlex(
      {
        store,
        client,
        hasApiKey: apiKey !== null,
        resume: values.resume,
        log: console.log,
        // Tests point this at a local server.
        baseUrl: process.env.OPENALEX_API_URL ?? OPENALEX_URL,
      },
      sources,
    );

    const seconds = Math.round((Date.now() - startedAt) / 1000);
    console.log(
      `\nSources: ${summary.succeeded.length} harvested, ${summary.alreadyDone.length} already done, ` +
        `${summary.failed.length} failed, ${summary.notReached.length} not reached`,
    );
    for (const { id, reason } of summary.failed) console.log(`  failed: ${id}: ${reason}`);
    console.log(`Requests: ${client.requestCount} in ${seconds} s`);
    await writeReport(store, sources, join('data', 'build', 'openalex-report.csv'));
    if (summary.stopReason !== null) {
      console.log(`Stopped early: ${summary.stopReason}\nContinue later with --resume.`);
    }
    if (summary.failed.length > 0 || summary.stopReason !== null) process.exitCode = 1;
  } finally {
    await store.close();
  }
}
