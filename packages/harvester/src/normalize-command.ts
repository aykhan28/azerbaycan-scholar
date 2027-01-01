import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { detectTextLanguage, titleKey } from '@azerbaycan-scholar/normalize';
import {
  openStore,
  workId,
  type ReplaceWorksResult,
  type Store,
  type WorkEntry,
} from '@azerbaycan-scholar/store';
import { stringify } from 'csv-stringify/sync';
import { personKey } from './authors.ts';
import { buildWork, chooseAbstracts, HIDDEN_EMAIL } from './build-work.ts';
import { decideWorks, readDecisions, type Decisions } from './decide-works.ts';
import { isFileUrl } from './landing-page.ts';
import { parseSuppressions } from './suppressions.ts';

const EXAMPLES = 10;

export interface NormalizeReport {
  changes: ReplaceWorksResult;
  /** One row per source. */
  sources: Record<string, string | number>[];
  /** Every group of registrations that became one work. */
  merged: { work_id: string; verdict: string; doi: string; other: string; title: string }[];
  markdown: string;
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return new Map([...counts].sort((a, b) => b[1] - a[1]));
}

function table(rows: Iterable<[string, number]>): string {
  return `| | Count |\n|---|---:|\n${[...rows].map(([name, n]) => `| ${name} | ${n} |`).join('\n')}`;
}

/** The same title, year and first author in several journals. These stay separate works. */
function countAcrossSources(entries: WorkEntry[]): number {
  const sources = new Map<string, Set<string>>();
  for (const { work } of entries) {
    const author = personKey(work.authors[0]?.name ?? '');
    if (author === '') continue;
    const key = [titleKey(work.title), work.pubYear, author].join('|');
    sources.set(key, (sources.get(key) ?? new Set()).add(work.sourceId));
  }
  return [...sources.values()].filter(({ size }) => size > 1).length;
}

/** Rebuilds `works` and `language_review` from the harvest records and the decisions in git. */
export async function normalizeWorks(
  store: Store,
  decisions: Decisions,
  suppressions: Map<string, string>,
): Promise<NormalizeReport> {
  const { articles, nonArticles } = await decideWorks(store, decisions);
  if (articles.length === 0) throw new Error('No harvested works. Run "pnpm harvest run" first.');

  const accepted = articles.filter(({ verdict }) => verdict === 'az');
  const unusedSuppressions = new Set(suppressions.keys());
  const built = accepted.map((article) => {
    const work = buildWork(
      article,
      {
        source: article.source,
        confidence: article.source === 'detector' ? article.guess.confidence : null,
      },
      article.pageTitles,
    );
    const { outcome: abstractOutcome } = chooseAbstracts(
      [article.work, ...article.duplicates].flatMap(({ abstracts }) => abstracts),
    );
    const keys = [workId(work), work.doi, ...work.doiAlt].filter((key) => key !== null);
    const key = keys.find((candidate) => suppressions.has(candidate));
    for (const used of keys) unusedSuppressions.delete(used);
    return {
      article,
      work,
      abstractOutcome,
      suppressedReason: suppressions.get(key ?? '') ?? null,
    };
  });
  const changes = await store.replaceWorks(
    built.map(({ work, suppressedReason }) => ({ work, suppressedReason })),
  );
  const unsure = articles.filter(({ verdict }) => verdict === 'review');
  await store.replaceLanguageReviews(
    unsure.map(({ work, guess }) => ({
      harvestRecordId: work.recordId,
      guess: guess.language,
      confidence: guess.confidence,
      decision: null,
    })),
  );

  const bySource = countBy(
    [
      ...articles.map(({ work, verdict }) => `${work.sourceId} ${verdict}`),
      ...nonArticles.map(({ sourceId }) => `${sourceId} not_article`),
    ],
    (key) => key,
  );
  const sources = (await store.listSources())
    .map(({ id, nameOriginal }) => ({
      id,
      name: nameOriginal,
      az: bySource.get(`${id} az`) ?? 0,
      not_az: bySource.get(`${id} not_az`) ?? 0,
      review: bySource.get(`${id} review`) ?? 0,
      not_article: bySource.get(`${id} not_article`) ?? 0,
    }))
    .filter((row) => row.az + row.not_az + row.review + row.not_article > 0)
    .sort((a, b) => b.az - a.az);

  const groups = articles.filter(({ duplicates }) => duplicates.length > 0);
  const merged = groups.map(({ work, duplicates, verdict }) => ({
    work_id: workId({ ...work, title: work.title ?? '' }),
    verdict,
    doi: work.key,
    other: duplicates.map(({ key }) => key).join(' '),
    title: work.title ?? '',
  }));
  const order = (id: string) => createHash('sha256').update(id).digest('hex');
  const examples = merged
    .filter(({ verdict }) => verdict === 'az')
    .sort((a, b) => (order(a.work_id) < order(b.work_id) ? -1 : 1))
    .slice(0, EXAMPLES);

  const isAz = (text: string) => detectTextLanguage(text).language === 'az';
  const count = (test: (item: (typeof built)[number]) => boolean) => built.filter(test).length;
  const hasEmail = ({ work }: (typeof built)[number]) =>
    [work.abstract, ...work.abstractAlt.map(({ text }) => text)].some((text) =>
      text?.includes(HIDDEN_EMAIL),
    );
  const facts: [string, number][] = [
    ['Works', built.length],
    ['Suppressed', count(({ suppressedReason }) => suppressedReason !== null)],
    [
      'Title replaced by the Azerbaijani one',
      count(({ article, work }) => work.title !== article.work.title),
    ],
    ['No Azerbaijani title known', count(({ work }) => !isAz(work.title))],
    ['Abstract in Azerbaijani', count(({ work }) => work.abstract !== null)],
    [
      'Only a translated abstract',
      count(({ work }) => work.abstract === null && work.abstractAlt.length > 0),
    ],
    [
      'Mixed-language abstract separated by language',
      count(({ abstractOutcome }) => abstractOutcome === 'split'),
    ],
    [
      'Mixed-language abstract given line breaks only',
      count(({ abstractOutcome }) => abstractOutcome === 'line-broken'),
    ],
    ['Abstract left untouched', count(({ abstractOutcome }) => abstractOutcome === 'unchanged')],
    ['No authors', count(({ work }) => work.authors.length === 0)],
    ['Joined author names separated', count(({ work }) => work.authors.some((a) => a.nameSplit))],
    ['No landing URL, not shown', count(({ work }) => work.landingUrl === null)],
    [
      'Publisher registered a file, link goes to the DOI',
      count(
        ({ article: { work }, work: { landingUrl } }) =>
          landingUrl !== null && work.urls.length > 0 && work.urls.every(isFileUrl),
      ),
    ],
    ['E-mail address hidden in an abstract', count(hasEmail)],
    ['Works without DOI', count(({ work }) => work.doi === null)],
    ['Same article in several journals, kept apart', countAcrossSources(built)],
  ];
  const verdicts = countBy(articles, ({ verdict, source }) => `${verdict}, by ${source}`);
  const markdown = [
    '# Normalize report',
    '## Harvested works',
    table([
      ['Not an article', nonArticles.length],
      ['Registered more than once, joined', groups.length],
      ['Articles', articles.length],
      ...verdicts,
    ]),
    '## Works',
    table(facts),
    '## Joined registrations',
    `${groups.length} groups, ${groups.filter(({ verdict }) => verdict === 'az').length} of them ` +
      `Azerbaijani. All are in normalize-merged.csv. ${examples.length} random Azerbaijani ones:`,
    examples.map(({ doi, other, title }) => `- ${title}: \`${doi}\` + \`${other}\``).join('\n'),
    '## Works by source',
    `| Source | az | not az | review | not an article |\n|---|---:|---:|---:|---:|\n${sources
      .map(
        (row) => `| ${row.id} | ${row.az} | ${row.not_az} | ${row.review} | ${row.not_article} |`,
      )
      .join('\n')}`,
    ...(unusedSuppressions.size > 0
      ? ['## Suppressions without a work', [...unusedSuppressions].join('\n')]
      : []),
  ].join('\n\n');
  return { changes, sources, merged, markdown: `${markdown}\n` };
}

/** `pnpm harvest normalize` */
export async function normalizeCommand(): Promise<void> {
  const store = await openStore();
  try {
    const suppressions = parseSuppressions(
      readFileSync(join('data', 'decisions', 'suppressed.csv'), 'utf8'),
    );
    const report = await normalizeWorks(store, readDecisions(), suppressions);
    const directory = join('data', 'build');
    writeFileSync(join(directory, 'normalize-report.md'), report.markdown);
    writeFileSync(
      join(directory, 'normalize-sources.csv'),
      stringify(report.sources, { header: true }),
    );
    writeFileSync(
      join(directory, 'normalize-merged.csv'),
      stringify(report.merged, { header: true }),
    );
    const { inserted, updated, unchanged, deleted } = report.changes;
    console.log(report.markdown);
    console.log(
      `Works: ${inserted} inserted, ${updated} updated, ${unchanged} unchanged, ${deleted} deleted`,
    );
  } finally {
    await store.close();
  }
}
