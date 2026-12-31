import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Database } from 'better-sqlite3';

interface Migration {
  name: string;
  sql: string;
  checksum: string;
}

function readMigrations(directory: string): Migration[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => {
      const sql = readFileSync(join(directory, name), 'utf8').replaceAll('\r\n', '\n');
      return { name, sql, checksum: createHash('sha256').update(sql, 'utf8').digest('hex') };
    });
}

function appliedMigrations(db: Database): Map<string, string> {
  const exists = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
    .get();
  if (!exists) return new Map();
  const rows = db
    .prepare<[], { name: string; checksum: string }>('SELECT name, checksum FROM schema_migrations')
    .all();
  return new Map(rows.map((row) => [row.name, row.checksum]));
}

/** Lists migrations not applied yet. Throws when an applied one was edited or removed. */
export function pendingMigrations(db: Database, directory: string): Migration[] {
  const migrations = readMigrations(directory);
  const applied = appliedMigrations(db);
  const files = new Map(migrations.map((migration) => [migration.name, migration.checksum]));
  for (const [name, checksum] of applied) {
    if (!files.has(name)) throw new Error(`Applied migration ${name} is missing`);
    if (files.get(name) !== checksum) {
      throw new Error(`Applied migration ${name} was changed; add a new migration instead`);
    }
  }
  return migrations.filter((migration) => !applied.has(migration.name));
}

/**
 * Applies pending migrations in file name order, each in its own transaction. Foreign keys are
 * not enforced while a migration runs, so it can rebuild a table, but all must hold at its end.
 */
export function migrate(db: Database, directory: string): string[] {
  const pending = pendingMigrations(db, directory);
  if (pending.length === 0) return [];

  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)',
  );
  db.function('gzip', { deterministic: true }, (text) => gzipSync(text as string));
  const record = db.prepare(
    'INSERT INTO schema_migrations (name, checksum, applied_at) VALUES (?, ?, ?)',
  );
  const apply = db.transaction((migration: Migration) => {
    db.exec(migration.sql);
    const broken = db.pragma('foreign_key_check') as unknown[];
    if (broken.length > 0) {
      throw new Error(`Migration ${migration.name} breaks ${broken.length} foreign keys`);
    }
    record.run(migration.name, migration.checksum, new Date().toISOString());
  });
  // SQLite ignores this pragma inside a transaction, so it is set around them.
  const enforced = db.pragma('foreign_keys', { simple: true });
  db.pragma('foreign_keys = OFF');
  try {
    for (const migration of pending) apply(migration);
  } finally {
    db.pragma(`foreign_keys = ${enforced}`);
  }
  return pending.map((migration) => migration.name);
}
