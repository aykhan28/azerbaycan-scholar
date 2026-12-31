import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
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

  it('compresses stored payloads without changing them', () => {
    const migrations = join(import.meta.dirname, '../migrations');
    for (const name of ['0002_openalex_harvest_method.sql', '0003_harvest_run_cursor.sql']) {
      copyFileSync(join(migrations, name), join(directory, name));
    }
    migrate(db, directory);
    const payload = JSON.stringify({ title: 'İŞIĞIN əksi — Мәммәдов', n: [1, null] });
    db.exec(`INSERT INTO sources (id, type, name_original, harvest_method)
             VALUES ('a', 'journal', 'A', 'openalex')`);
    db.prepare(
      "INSERT INTO harvest_records VALUES ('openalex:W1', 'openalex', 'W1', 'a', ?, 't')",
    ).run(payload);
    db.exec("INSERT INTO language_review (harvest_record_id) VALUES ('openalex:W1')");

    copyFileSync(
      join(migrations, '0004_compress_payloads.sql'),
      join(directory, '0004_compress_payloads.sql'),
    );
    migrate(db, directory);
    const stored = db.prepare('SELECT payload FROM harvest_records').pluck().get() as Buffer;
    expect(gunzipSync(stored).toString('utf8')).toBe(payload);
    expect(() => db.exec('DELETE FROM harvest_records')).toThrow('FOREIGN KEY');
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

  it('allows a new harvest method in 0002 and keeps rows that point to a source', () => {
    db.pragma('foreign_keys = ON');
    migrate(db, directory);
    db.exec(`
      INSERT INTO sources (id, type, name_original, harvest_method, issns, notes)
        VALUES ('a', 'journal', 'Elmi əsər', 'manual', '["3006-1342"]', 'qeyd');
      INSERT INTO works (id, source_id, title, language_source, created_at, updated_at)
        VALUES ('w', 'a', 'Başlıq', 'detector', 'now', 'now');
      INSERT INTO work_authors (work_id, position, name_raw) VALUES ('w', 1, 'Əliyev');
    `);
    const source = db.prepare('SELECT * FROM sources').get();
    copyFileSync(
      join(INIT, '../0002_openalex_harvest_method.sql'),
      join(directory, '0002_openalex_harvest_method.sql'),
    );

    expect(migrate(db, directory)).toEqual(['0002_openalex_harvest_method.sql']);
    expect(db.prepare('SELECT * FROM sources').get()).toEqual(source);
    expect(db.prepare('SELECT COUNT(*) FROM work_authors').pluck().get()).toBe(1);

    const work = db.prepare('SELECT * FROM works').get();
    const landing = '0006_landing_language_source.sql';
    copyFileSync(join(INIT, '..', landing), join(directory, landing));
    expect(migrate(db, directory)).toEqual([landing]);
    expect(db.prepare('SELECT * FROM works').get()).toEqual(work);
    expect(db.prepare('SELECT COUNT(*) FROM work_authors').pluck().get()).toBe(1);
    db.exec("UPDATE works SET language_source = 'landing'");

    db.exec("UPDATE sources SET harvest_method = 'openalex'");
    expect(() => db.exec("UPDATE sources SET harvest_method = 'rss'")).toThrow('CHECK');
    expect(() => db.exec("UPDATE works SET source_id = 'b'")).toThrow('FOREIGN KEY');
  });

  it('rolls back a migration that breaks a foreign key', () => {
    db.pragma('foreign_keys = ON');
    migrate(db, directory);
    writeFileSync(
      join(directory, '0002_bad.sql'),
      "INSERT INTO harvest_runs (id, source_id, api, started_at, status) VALUES ('r', 'nope', 'oai', 'now', 'running');",
    );
    expect(() => migrate(db, directory)).toThrow('breaks 1 foreign keys');
    expect(db.prepare('SELECT COUNT(*) FROM harvest_runs').pluck().get()).toBe(0);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  });
});
