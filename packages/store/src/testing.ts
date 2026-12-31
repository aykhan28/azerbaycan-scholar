import Database from 'better-sqlite3';
import { migrationsDirectory } from './location.ts';
import { migrate } from './migrate.ts';
import { createSqliteStore } from './sqlite-store.ts';
import type { Store } from './types.ts';

/** An empty, migrated store that lives in memory. For tests of other packages. */
export function openMemoryStore(): Store {
  const db = new Database(':memory:');
  migrate(db, migrationsDirectory());
  return createSqliteStore(db);
}
