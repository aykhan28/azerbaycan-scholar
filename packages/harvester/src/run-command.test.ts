import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openTestStore } from '@azerbaycan-scholar/store/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startCrossrefMock } from './crossref-mock.ts';
import { mockWorks, startOpenAlexMock } from './openalex-mock.ts';

const PACKAGES = resolve(import.meta.dirname, '../..');
const CLI = join(import.meta.dirname, 'cli.ts');

let root: string;
let database: string;

// The real command runs in a directory that looks like the repository but has its own data.
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'harvest-'));
  writeFileSync(join(root, 'pnpm-workspace.yaml'), '');
  symlinkSync(PACKAGES, join(root, 'packages'));
  mkdirSync(join(root, 'data/build'), { recursive: true });
  database = join(root, 'data/build/scholar.sqlite');
});

afterEach(() => rmSync(root, { recursive: true }));

type Api = 'openalex' | 'crossref';

function harvest(api: Api, url: string, ...args: string[]) {
  const child = spawn(process.execPath, [CLI, 'run', '--api', api, ...args], {
    cwd: root,
    env: {
      ...process.env,
      OPENALEX_API_URL: url,
      CROSSREF_API_URL: url,
      OPENALEX_API_KEY: 'test-key',
      HARVESTER_CONTACT_EMAIL: 'bot@example.org',
    },
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exit = new Promise<{ code: number | null; signal: string | null; output: string }>((done) =>
    child.on('close', (code, signal) => done({ code, signal, output })),
  );
  return { child, exit };
}

const crossrefItems = Array.from({ length: 2500 }, (_, index) => ({ DOI: `10.1234/A.${index}` }));

const scenarios = [
  {
    api: 'openalex' as const,
    start: () => startOpenAlexMock({ works: { S1: mockWorks(1, 450) } }),
    killAt: 'cursor=200',
    saved: { records: 200, cursor: '200' },
    output: '450 works, 225 tagged az, resumed',
    positions: ['S1 200', 'S1 300', 'S1 400', 'S1 450'],
    total: 450,
    counts: { expected: 450, saved: 450, taggedAz: 225 },
  },
  {
    api: 'crossref' as const,
    start: () => startCrossrefMock({ '2663-4619': crossrefItems }),
    killAt: 'cursor=1000',
    saved: { records: 1000, cursor: '2663-4619 1000' },
    output: '2663-4619 2500 works, resumed',
    positions: ['2663-4619 1000', '2663-4619 2000'],
    total: 2500,
    counts: { 'total:2663-4619': 2500, 'fetched:2663-4619': 2500 },
  },
];

describe('pnpm harvest run', () => {
  it.each(scenarios)(
    'continues a killed $api run without gaps or copies',
    async (scenario) => {
      const { api, total } = scenario;
      const mock = await scenario.start();
      try {
        const setup = openTestStore(database);
        await setup.upsertSource({
          id: 'a',
          type: 'journal',
          nameOriginal: 'A',
          nameLatin: null,
          publisher: null,
          country: 'AZ',
          issns: ['2663-4619'],
          doiPrefix: null,
          openalexSourceId: 'S1',
          homepageUrl: null,
          platform: 'unknown',
          oaiEndpoint: null,
          aakRecognized: false,
          aakFields: [],
          harvestMethod: 'openalex_crossref',
          active: true,
          notes: null,
        });
        await setup.close();

        const first = harvest(api, mock.url, '--all');
        mock.intercept = (request) => {
          // Never answer this page; kill the process while it waits.
          if (!request.url?.includes(scenario.killAt)) return false;
          first.child.kill('SIGKILL');
          return true;
        };
        expect(await first.exit).toMatchObject({ signal: 'SIGKILL' });

        const between = openTestStore(database);
        expect(await between.listHarvestRuns('a')).toMatchObject([
          { status: 'running', cursor: scenario.saved.cursor },
        ]);
        expect(await between.countHarvestRecords({ sourceId: 'a', sourceApi: api })).toBe(
          scenario.saved.records,
        );
        await between.close();

        mock.intercept = () => false;
        mock.positions.length = 0;
        const second = await harvest(api, mock.url, '--all', '--resume').exit;
        expect(second.output).toContain(scenario.output);
        expect(second.output).not.toMatch(/test-key|bot@example/);
        expect(second.code).toBe(0);
        expect(mock.positions).toEqual(scenario.positions);

        const after = openTestStore(database);
        const records = await after.listHarvestRecords({ limit: 5000 });
        expect(new Set(records.map((record) => record.externalId)).size).toBe(total);
        expect(records).toHaveLength(total);
        expect(await after.listHarvestRuns('a')).toMatchObject([
          { status: 'succeeded', counts: scenario.counts },
        ]);
        await after.close();
      } finally {
        await mock.close();
      }
    },
    20_000,
  );

  it('explains wrong arguments', async () => {
    const setup = openTestStore(database);
    await setup.close();
    expect(await harvest('openalex', 'http://127.0.0.1:1').exit).toMatchObject({ code: 1 });
    const unknown = await harvest('openalex', 'http://127.0.0.1:1', '--source', 'nope').exit;
    expect(unknown).toMatchObject({ code: 1 });
    expect(unknown.output).toContain('Unknown source "nope"');
  }, 20_000);
});
