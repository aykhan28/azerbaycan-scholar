import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { openStore, type Source } from '@azerbaycan-scholar/store';
import { stringify } from 'csv-stringify/sync';
import { harvestCrossref } from './crossref.ts';
import { createHttpClient } from './http-client.ts';
import { harvestOpenAlex } from './openalex.ts';
import { crossrefReport, openAlexReport } from './reports.ts';

const REPOSITORY_URL = 'https://github.com/aykhan28/azerbaycan-scholar';

const USAGE =
  'Usage: pnpm harvest run --api <openalex|crossref> (--all | --source <id> ...) [--resume]';

type Api = 'openalex' | 'crossref';

const HARVEST_METHODS: Record<Api, string[]> = {
  openalex: ['openalex_crossref', 'openalex'],
  crossref: ['openalex_crossref'],
};

function selectSources(api: Api, sources: Source[], ids: string[], all: boolean): Source[] {
  const covered = (source: Source) => HARVEST_METHODS[api].includes(source.harvestMethod);
  if (all) return sources.filter((source) => source.active && covered(source));
  return [...new Set(ids)].map((id) => {
    const source = sources.find((candidate) => candidate.id === id);
    if (!source) throw new Error(`Unknown source "${id}". Run "pnpm harvest sources:sync" first.`);
    if (!covered(source)) {
      throw new Error(`Source "${id}" has harvest method "${source.harvestMethod}"`);
    }
    return source;
  });
}

/** Shortest time between two requests, from the limits of each API. */
function minIntervalMs(api: Api, contact: string | null): number {
  if (api === 'openalex') return 200;
  // Crossref allows three list requests per second with a contact address, else one.
  return contact ? 350 : 1100;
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
  const { api } = values;
  const all = values.all || values.source.includes('all');
  if ((api !== 'openalex' && api !== 'crossref') || (!all && values.source.length === 0)) {
    throw new Error(USAGE);
  }

  if (existsSync('.env')) process.loadEnvFile('.env');
  const apiKey = (api === 'openalex' && process.env.OPENALEX_API_KEY?.trim()) || null;
  const contact = process.env.HARVESTER_CONTACT_EMAIL?.trim() || null;
  if (api === 'openalex' && !apiKey) {
    console.warn(
      'Warning: OPENALEX_API_KEY is not set. The daily budget is 1,000 requests instead of ' +
        '10,000, and sources with more than 10,000 works cannot be harvested.',
    );
  }
  if (!contact) {
    console.warn('Warning: HARVESTER_CONTACT_EMAIL is not set, so requests carry no contact.');
  }

  const client = createHttpClient({
    // Crossref's polite pool accepts the address here, which keeps it out of URLs.
    userAgent: `AzerbaycanScholarBot/0.1 (+${REPOSITORY_URL}${contact ? `; mailto:${contact}` : ''})`,
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    secrets: [apiKey, contact].filter((value) => value !== null),
    minIntervalMs: minIntervalMs(api, contact),
  });

  const store = await openStore();
  try {
    const sources = selectSources(api, await store.listSources(), values.source, all);
    const startedAt = Date.now();
    const options = { store, client, resume: values.resume, log: console.log };
    // Tests point the URLs at a local server.
    const summary =
      api === 'openalex'
        ? await harvestOpenAlex(
            { ...options, hasApiKey: apiKey !== null, baseUrl: process.env.OPENALEX_API_URL },
            sources,
          )
        : await harvestCrossref({ ...options, baseUrl: process.env.CROSSREF_API_URL }, sources);

    const seconds = Math.round((Date.now() - startedAt) / 1000);
    console.log(
      `\nSources: ${summary.succeeded.length} harvested, ${summary.alreadyDone.length} already done, ` +
        `${summary.failed.length} failed, ${summary.notReached.length} not reached`,
    );
    for (const { id, reason } of summary.failed) console.log(`  failed: ${id}: ${reason}`);
    console.log(`Requests: ${client.requestCount} in ${seconds} s`);

    const report = await (api === 'openalex' ? openAlexReport : crossrefReport)(store, sources);
    const path = join('data', 'build', `${api}-report.csv`);
    writeFileSync(path, stringify(report.rows, { header: true }));
    for (const line of report.lines) console.log(line);
    console.log(`Report: ${path}`);

    if (summary.stopReason !== null) {
      console.log(`Stopped early: ${summary.stopReason}\nContinue later with --resume.`);
    }
    if (summary.failed.length > 0 || summary.stopReason !== null) process.exitCode = 1;
  } finally {
    await store.close();
  }
}
