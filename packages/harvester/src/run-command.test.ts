import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openTestStore } from '@azerbaycan-scholar/store/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

function harvest(url: string, ...args: string[]) {
  const child = spawn(process.execPath, [CLI, 'run', '--api', 'openalex', ...args], {
    cwd: root,
    env: { ...process.env, OPENALEX_API_URL: url, OPENALEX_API_KEY: 'test-key' },
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exit = new Promise<{ code: number | null; signal: string | null; output: string }>((done) =>
    child.on('close', (code, signal) => done({ code, signal, output })),
  );
  return { child, exit };
}

describe('pnpm harvest run', () => {
  it('continues where a killed process stopped, without gaps or copies', async () => {
    const works = mockWorks(1, 450);
    const mock = await startOpenAlexMock({ works: { S1: works } });
    try {
      const setup = openTestStore(database);
      await setup.upsertSource({
        id: 'a',
        type: 'journal',
        nameOriginal: 'A',
        nameLatin: null,
        publisher: null,
        country: 'AZ',
        issns: [],
        doiPrefix: null,
        openalexSourceId: 'S1',
        homepageUrl: null,
        platform: 'unknown',
        oaiEndpoint: null,
        aakRecognized: false,
        aakFields: [],
        harvestMethod: 'openalex',
        active: true,
        notes: null,
      });
      await setup.close();

      const first = harvest(mock.url, '--all');
      mock.intercept = (request) => {
        // Never answer the third page; kill the process while it waits.
        if (!request.url?.includes('cursor=200')) return false;
        first.child.kill('SIGKILL');
        return true;
      };
      expect(await first.exit).toMatchObject({ signal: 'SIGKILL' });

      const between = openTestStore(database);
      expect(await between.listHarvestRuns('a')).toMatchObject([
        { status: 'running', cursor: '200', counts: { saved: 200 } },
      ]);
      expect(await between.countHarvestRecords({ sourceId: 'a', sourceApi: 'openalex' })).toBe(200);
      await between.close();

      mock.intercept = () => false;
      mock.positions.length = 0;
      const second = await harvest(mock.url, '--all', '--resume').exit;
      expect(second.output).toContain('450 works, 225 tagged az, resumed');
      expect(second.output).not.toContain('test-key');
      expect(second.code).toBe(0);
      expect(mock.positions).toEqual(['S1 200', 'S1 300', 'S1 400', 'S1 450']);

      const after = openTestStore(database);
      const records = await after.listHarvestRecords({ limit: 1000 });
      expect(new Set(records.map((record) => record.externalId)).size).toBe(450);
      expect(records).toHaveLength(450);
      expect(await after.listHarvestRuns('a')).toMatchObject([
        { status: 'succeeded', counts: { expected: 450, saved: 450, taggedAz: 225 } },
      ]);
      await after.close();
    } finally {
      await mock.close();
    }
  }, 20_000);

  it('explains wrong arguments', async () => {
    const setup = openTestStore(database);
    await setup.close();
    expect(await harvest('http://127.0.0.1:1').exit).toMatchObject({ code: 1 });
    const unknown = await harvest('http://127.0.0.1:1', '--source', 'nope').exit;
    expect(unknown).toMatchObject({ code: 1 });
    expect(unknown.output).toContain('Unknown source "nope"');
  }, 20_000);
});
