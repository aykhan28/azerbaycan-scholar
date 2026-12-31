import Database from 'better-sqlite3';
import { migrationsDirectory } from './location.ts';
import { migrate } from './migrate.ts';
import { createSqliteStore } from './sqlite-store.ts';
import type { Store } from './types.ts';

/** A migrated store in the given file, or an empty one in memory. For tests of other packages. */
export function openTestStore(path = ':memory:'): Store {
  const db = new Database(path);
  migrate(db, migrationsDirectory());
  return createSqliteStore(db);
}
