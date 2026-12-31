import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { openStore, type Store } from '@azerbaycan-scholar/store';
import { stringify } from 'csv-stringify/sync';
import { GROUPS, groupWorks, pickSpread, REVIEW_GROUPS } from './landing-groups.ts';
import {
  createLandingFetcher,
  HOST_LEFT,
  isFileUrl,
  type LandingFetcher,
  type LandingOutcome,
} from './landing-page.ts';
import {
  readLandingRecords,
  siteOf,
  toLandingRecord,
  type LandingRecord,
} from './landing-records.ts';
import { ARTICLE_SIGNALS, readSignals, SIGNAL_KINDS, statedLanguage } from './landing-signals.ts';
import { parseLandingSites } from './landing-sites.ts';
import { parseLanguageDecisions, type LanguageDecision } from './language-decisions.ts';
import { readWorkMetadata, type WorkMetadata } from './work-metadata.ts';

const BOT = 'AzerbaycanScholarBot';
const REPOSITORY_URL = 'https://github.com/aykhan28/azerbaycan-scholar';
const HOST_INTERVAL_MS = 4000;
/** Hosts visited at the same time. */
const WORKERS = 6;
const MAX_SAMPLE = 100;
const DECISIONS_CSV = join('data', 'decisions', 'language-review.csv');
const SITES_CSV = join('data', 'decisions', 'landing-language-sites.csv');

interface SampleItem {
  work: WorkMetadata;
  group: string;
  decision: LanguageDecision | null;
}

function createFetcher(): LandingFetcher {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const contact = process.env.HARVESTER_CONTACT_EMAIL?.trim();
  if (!contact) console.warn('Warning: HARVESTER_CONTACT_EMAIL is not set.');
  return createLandingFetcher({
    bot: BOT,
    userAgent: `${BOT}/0.1 (+${REPOSITORY_URL}${contact ? `; mailto:${contact}` : ''})`,
    hostIntervalMs: HOST_INTERVAL_MS,
  });
}

/** Opens the page of each work once and saves what it says. */
async function openAll(
  store: Store,
  works: WorkMetadata[],
  stored: Map<string, LandingRecord>,
): Promise<void> {
  const fetcher = createFetcher();
  const startedAt = Date.now();
  const queue = [...works];
  const worker = async () => {
    for (let work = queue.shift(); work; work = queue.shift()) {
      const { key, sourceId, url } = work;
      const outcome: LandingOutcome = url
        ? await fetcher.open(url)
        : { status: 'error', url: '', reason: 'No address' };
      const payload = toLandingRecord(url ?? '', outcome);
      stored.set(key, payload);
      // Not requested at all, so there is nothing to remember about this work.
      if (outcome.status === 'blocked' && outcome.reason.startsWith(HOST_LEFT)) continue;
      // Saved one by one, so that an interrupted run opens no page twice.
      await store.saveHarvestRecords([
        { sourceApi: 'landing', externalId: key, sourceId, payload },
      ]);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  console.log(`Requests: ${fetcher.requestCount} in ${seconds} s`);
}

function printOutcomes(works: WorkMetadata[], stored: Map<string, LandingRecord>): void {
  const counts = new Map<string, number>();
  for (const { key } of works) {
    const record = stored.get(key);
    const language = record?.signals ? (statedLanguage(record.signals) ?? 'no clear language') : '';
    const line = `${siteOf(record?.finalUrl ?? '')}: ${record?.status} ${record?.reason ?? language}`;
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  for (const [line, count] of [...counts].sort((a, b) => b[1] - a[1])) {
    console.log(`${count} x ${line}`);
  }
}

/** Opens chosen works, to check what a site says about works we know. */
async function openChosen(keys: string[]): Promise<void> {
  const store = await openStore();
  try {
    const works = await readWorkMetadata(store);
    const chosen = keys.map((key) => {
      const work = works.get(key);
      if (!work) throw new Error(`Unknown work "${key}"`);
      return work;
    });
    const stored = await readLandingRecords(store);
    await openAll(
      store,
      chosen.filter(({ key }) => !stored.has(key)),
      stored,
    );
    for (const { key, title } of chosen) {
      const record = stored.get(key);
      const said = record?.signals ? JSON.stringify(readSignals(record.signals)) : record?.reason;
      console.log(`${key} | ${record?.status} | ${said} | ${title}`);
    }
  } finally {
    await store.close();
  }
}

/** Opens the works in review on the sites whose language signal the maintainer trusts. */
async function openTrusted(): Promise<void> {
  const sites = parseLandingSites(readFileSync(SITES_CSV, 'utf8'));
  const decisions = parseLanguageDecisions(readFileSync(DECISIONS_CSV, 'utf8'));
  const store = await openStore();
  try {
    const groups = groupWorks((await readWorkMetadata(store)).values());
    const stored = await readLandingRecords(store);
    for (const group of REVIEW_GROUPS) {
      const works = (groups.get(group) ?? []).filter(
        ({ key, url }) =>
          url !== null &&
          !isFileUrl(url) &&
          !decisions.has(key) &&
          sites.get(siteOf(url)) === 'trusted',
      );
      const queue = works.filter(({ key }) => !stored.has(key));
      console.log(`${group}: ${works.length} works on trusted sites, ${queue.length} to open`);
      await openAll(store, queue, stored);
      printOutcomes(works, stored);
    }
  } finally {
    await store.close();
  }
}

/** `pnpm harvest landing-lang`: what landing pages say about the language of works. */
export async function landingLanguageCommand(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      sample: { type: 'string' },
      work: { type: 'string', multiple: true },
      trusted: { type: 'boolean' },
    },
  });
  if (values.trusted) return openTrusted();
  if (values.work) return openChosen(values.work);
  const size = Number(values.sample);
  if (!Number.isInteger(size) || size < 1 || size > MAX_SAMPLE) {
    throw new Error(
      `Usage: pnpm harvest landing-lang (--sample <1-${MAX_SAMPLE}> | --work <doi> ... | --trusted)`,
    );
  }
  return openSample(size);
}

/** The pilot: a sample of the unclear works, spread over journals. */
async function openSample(size: number): Promise<void> {
  const store = await openStore();
  try {
    const decisions = parseLanguageDecisions(readFileSync(DECISIONS_CSV, 'utf8'));
    const works = await readWorkMetadata(store);
    const groups = groupWorks(works.values());

    const sample: SampleItem[] = [];
    const used = new Map<string, number>();
    for (const [key, decision] of decisions) {
      const work = works.get(key);
      if (!work || sample.length >= size) continue;
      const group = GROUPS.find((name) => groups.get(name)?.includes(work)) ?? 'other';
      sample.push({ work, group, decision });
      used.set(work.sourceId, (used.get(work.sourceId) ?? 0) + 1);
    }
    const free = size - sample.length;
    for (const [index, group] of GROUPS.entries()) {
      const share = Math.floor((free + index) / GROUPS.length);
      const candidates = (groups.get(group) ?? []).filter(({ key }) => !decisions.has(key));
      for (const work of pickSpread(candidates, share, used)) {
        sample.push({ work, group, decision: null });
      }
    }

    const stored = await readLandingRecords(store);
    const queue = sample.filter(({ work }) => !stored.has(work.key));
    console.log(`Sample: ${sample.length} works, ${queue.length} not opened before`);
    await openAll(
      store,
      queue.map(({ work }) => work),
      stored,
    );

    const rows = sample.map(({ work, group, decision }) => {
      const record = stored.get(work.key);
      const found = record?.signals ? readSignals(record.signals) : {};
      const article = [...new Set(ARTICLE_SIGNALS.flatMap((kind) => found[kind] ?? []))];
      return {
        id: work.key,
        source: work.sourceId,
        group,
        decision: decision ?? '',
        status: record?.status ?? '',
        reason: record?.reason ?? '',
        host: siteOf(record?.finalUrl ?? ''),
        platform:
          record?.signals?.meta.find(({ name }) => name.toLowerCase() === 'generator')?.content ??
          '',
        article_language: article.join('+') || 'none',
        ...Object.fromEntries(SIGNAL_KINDS.map((kind) => [kind, (found[kind] ?? []).join('+')])),
        url: record?.finalUrl ?? '',
        title: work.title ?? '',
      };
    });
    const path = join('data', 'build', 'landing-lang-report.csv');
    writeFileSync(path, stringify(rows, { header: true }));

    const count = (test: (row: (typeof rows)[number]) => boolean) => rows.filter(test).length;
    for (const status of ['page', 'pdf', 'robots', 'blocked', 'error']) {
      console.log(`${status}: ${count((row) => row.status === status)}`);
    }
    for (const kind of SIGNAL_KINDS) {
      const byValue = new Map<string, number>();
      for (const row of rows as Record<string, string>[]) {
        const value = row[kind];
        if (value) byValue.set(value, (byValue.get(value) ?? 0) + 1);
      }
      const list = [...byValue].sort((a, b) => b[1] - a[1]).map(([value, n]) => `${value} ${n}`);
      console.log(`${kind}: ${list.join(', ') || 'none'}`);
    }
    for (const group of [...GROUPS, 'other']) {
      const members = rows.filter((row) => row.group === group);
      const said = members.filter((row) => row.article_language !== 'none');
      const az = said.filter((row) => row.article_language === 'az').length;
      console.log(
        `${group}: ${members.length} in sample, ${said.length} state a language, ${az} az`,
      );
    }
    const judged = rows.filter((row) => row.decision !== '' && row.article_language !== 'none');
    const same = judged.filter(
      (row) => (row.article_language === 'az') === (row.decision === 'az'),
    ).length;
    console.log(
      `Decisions: ${decisions.size}, language stated for ${judged.length}: ${same} agree, ` +
        `${judged.length - same} differ`,
    );

    for (const [group, members] of groups) {
      const open = members.filter(({ url }) => url !== null && !isFileUrl(url));
      const hosts = new Map<string, number>();
      for (const { url } of open) {
        const host = siteOf(url ?? '');
        hosts.set(host, (hosts.get(host) ?? 0) + 1);
      }
      const top = [...hosts].sort((a, b) => b[1] - a[1]).slice(0, 5);
      console.log(
        `All data, ${group}: ${members.length} works, ${members.length - open.length} lead to a ` +
          `file, ${open.length} on ${hosts.size} hosts (${top.map((pair) => pair.join(' ')).join(', ')})`,
      );
    }
    console.log(`Report: ${path}`);
  } finally {
    await store.close();
  }
}
