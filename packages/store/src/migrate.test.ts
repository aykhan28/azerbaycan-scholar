import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from './migrate.ts';

const INIT = join(import.meta.dirname, '../migrations/0001_init.sql');

let directory: string;
let db: Database.Database;

function schema(): unknown[] {
  return db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all();
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'store-migrate-'));
  copyFileSync(INIT, join(directory, '0001_init.sql'));
  db = new Database(join(directory, 'test.sqlite'));
});

afterEach(() => {
  db.close();
  rmSync(directory, { recursive: true });
});

describe('migrate', () => {
  it('creates the schema in an empty file and does nothing the second time', () => {
    expect(migrate(db, directory)).toEqual(['0001_init.sql']);
    const before = schema();
    const applied = db.prepare('SELECT * FROM schema_migrations').all();

    expect(migrate(db, directory)).toEqual([]);
    expect(schema()).toEqual(before);
    expect(db.prepare('SELECT * FROM schema_migrations').all()).toEqual(applied);

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .pluck()
      .all();
    expect(tables).toEqual([
      'harvest_records',
      'harvest_runs',
      'language_review',
      'schema_migrations',
      'sources',
      'work_authors',
      'works',
    ]);
  });

  it('applies only new files later', () => {
    migrate(db, directory);
    writeFileSync(join(directory, '0002_extra.sql'), 'CREATE TABLE extra (id TEXT);');
    expect(migrate(db, directory)).toEqual(['0002_extra.sql']);
  });

  it('fails when an applied file was changed', () => {
    migrate(db, directory);
    writeFileSync(join(directory, '0001_init.sql'), 'CREATE TABLE other (id TEXT);');
    expect(() => migrate(db, directory)).toThrow('0001_init.sql was changed');
  });

  it('fails when an applied file is missing', () => {
    migrate(db, directory);
    rmSync(join(directory, '0001_init.sql'));
    expect(() => migrate(db, directory)).toThrow('0001_init.sql is missing');
  });

  it('rolls back a migration that fails halfway and does not record it', () => {
    migrate(db, directory);
    writeFileSync(join(directory, '0002_bad.sql'), 'CREATE TABLE half (id TEXT); NOT SQL;');
    expect(() => migrate(db, directory)).toThrow();
    expect(schema()).not.toContainEqual(expect.objectContaining({ name: 'half' }));
    expect(db.prepare('SELECT name FROM schema_migrations').pluck().all()).toEqual([
      '0001_init.sql',
    ]);
  });
});
