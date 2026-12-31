import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { openStore, type Store } from '@azerbaycan-scholar/store';
import { stringify } from 'csv-stringify/sync';
import { GROUPS, groupWorks, pickSpread } from './landing-groups.ts';
import { createLandingFetcher, isFileUrl, type LandingOutcome } from './landing-page.ts';
import {
  ARTICLE_SIGNALS,
  extractSignals,
  readSignals,
  SIGNAL_KINDS,
  type LandingSignals,
} from './landing-signals.ts';
import { parseLanguageDecisions, type LanguageDecision } from './language-decisions.ts';
import { readWorkMetadata, type WorkMetadata } from './work-metadata.ts';

const BOT = 'AzerbaycanScholarBot';
const REPOSITORY_URL = 'https://github.com/aykhan28/azerbaycan-scholar';
const HOST_INTERVAL_MS = 4000;
/** Hosts visited at the same time. */
const WORKERS = 6;
/** This is a pilot; a full run needs its own decision. */
const MAX_SAMPLE = 100;

/** The payload of a "landing" harvest record. The page itself is not kept: it may be full text. */
interface LandingRecord {
  requestedUrl: string;
  finalUrl: string;
  status: LandingOutcome['status'];
  reason: string | null;
  signals: LandingSignals | null;
}

interface SampleItem {
  work: WorkMetadata;
  group: string;
  decision: LanguageDecision | null;
}

function toRecord(requestedUrl: string, outcome: LandingOutcome): LandingRecord {
  const page = outcome.status === 'page';
  return {
    requestedUrl,
    finalUrl: outcome.url,
    status: outcome.status,
    reason: page ? null : outcome.reason,
    signals: page ? extractSignals(outcome.html) : null,
  };
}

async function readStored(store: Store): Promise<Map<string, LandingRecord>> {
  const stored = new Map<string, LandingRecord>();
  let afterId: string | undefined;
  for (;;) {
    const records = await store.listHarvestRecords({ sourceApi: 'landing', afterId, limit: 1000 });
    for (const record of records) stored.set(record.externalId, record.payload as LandingRecord);
    if (records.length < 1000) return stored;
    afterId = records.at(-1)?.id;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** `pnpm harvest landing-lang --sample <n>`: what landing pages say about language, for a sample. */
export async function landingLanguageCommand(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { sample: { type: 'string' } } });
  const size = Number(values.sample);
  if (!Number.isInteger(size) || size < 1 || size > MAX_SAMPLE) {
    throw new Error(`Usage: pnpm harvest landing-lang --sample <1-${MAX_SAMPLE}>`);
  }
  if (existsSync('.env')) process.loadEnvFile('.env');
  const contact = process.env.HARVESTER_CONTACT_EMAIL?.trim();
  if (!contact) console.warn('Warning: HARVESTER_CONTACT_EMAIL is not set.');
  const fetcher = createLandingFetcher({
    bot: BOT,
    userAgent: `${BOT}/0.1 (+${REPOSITORY_URL}${contact ? `; mailto:${contact}` : ''})`,
    hostIntervalMs: HOST_INTERVAL_MS,
  });

  const store = await openStore();
  try {
    const decisions = parseLanguageDecisions(
      readFileSync(join('data', 'decisions', 'language-review.csv'), 'utf8'),
    );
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

    const stored = await readStored(store);
    const queue = sample.filter(({ work }) => !stored.has(work.key));
    console.log(`Sample: ${sample.length} works, ${queue.length} not opened before`);
    const startedAt = Date.now();
    const worker = async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const { key, sourceId, url } = item.work;
        const outcome: LandingOutcome = url
          ? await fetcher.open(url)
          : { status: 'error', url: '', reason: 'No address' };
        const payload = toRecord(url ?? '', outcome);
        // Saved one by one, so that an interrupted run opens no page twice.
        await store.saveHarvestRecords([
          { sourceApi: 'landing', externalId: key, sourceId, payload },
        ]);
        stored.set(key, payload);
      }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    console.log(`Requests: ${fetcher.requestCount} in ${seconds} s`);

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
        host: hostOf(record?.finalUrl ?? ''),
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
        const host = hostOf(url ?? '');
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
