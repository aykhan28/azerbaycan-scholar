import Database from 'better-sqlite3';
import { databasePath, migrationsDirectory } from './location.ts';
import { pendingMigrations } from './migrate.ts';
import { createSqliteStore } from './sqlite-store.ts';
import type { Store } from './types.ts';

export { WorkIdConflictError } from './errors.ts';
export type * from './types.ts';
export { workId, type WorkIdentity } from './work-id.ts';

/** Opens the project's data store. Run `pnpm store:migrate` first. */
export async function openStore(): Promise<Store> {
  let db;
  try {
    db = new Database(databasePath(), { fileMustExist: true });
  } catch (error) {
    throw new Error('Cannot open the data store. Run "pnpm store:migrate" first.', {
      cause: error,
    });
  }
  try {
    if (pendingMigrations(db, migrationsDirectory()).length > 0) {
      throw new Error('The data store is out of date. Run "pnpm store:migrate" first.');
    }
    return createSqliteStore(db);
  } catch (error) {
    db.close();
    throw error;
  }
}
