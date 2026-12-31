import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { databasePath, migrationsDirectory } from './location.ts';
import { migrate } from './migrate.ts';

const path = databasePath();
mkdirSync(dirname(path), { recursive: true });
const db = new Database(path);
try {
  const applied = migrate(db, migrationsDirectory());
  for (const name of applied) console.log(`Applied ${name}`);
  if (applied.length === 0) console.log('Nothing to apply');
  // Rebuilt tables leave their old pages in the file.
  else db.exec('VACUUM');
} finally {
  db.close();
}
