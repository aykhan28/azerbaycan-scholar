import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openStore, type Store, type Work } from '@azerbaycan-scholar/store';
import {
  formatSuppressions,
  normalizeSuppressionKey,
  parseSuppressionRows,
  type SuppressionRow,
} from './suppressions.ts';

export const DEFAULT_SUPPRESSED_PATH = join('data', 'decisions', 'suppressed.csv');

export interface SuppressResult {
  key: string;
  action: 'added' | 'updated';
  matchedWorkId: string | null;
}

export interface UnsuppressResult {
  removedKeys: string[];
  matchedWorkId: string | null;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function findMatchingWork(store: Store, key: string): Promise<Work | null> {
  const byId = await store.getWork(key, { includeHidden: true });
  if (byId) return byId;
  const works = await store.listWorks({ includeHidden: true });
  return works.find((work) => work.doi === key || work.doiAlt.includes(key)) ?? null;
}

function allKeysOf(work: Work | null, fallbackKey: string): Set<string> {
  const keys = new Set<string>([fallbackKey]);
  if (work) {
    keys.add(work.id);
    if (work.doi) keys.add(work.doi);
    for (const alt of work.doiAlt) keys.add(alt);
  }
  return keys;
}

function readExistingRows(csvPath: string): SuppressionRow[] {
  if (!existsSync(csvPath)) return [];
  return parseSuppressionRows(readFileSync(csvPath, 'utf8'));
}

/**
 * Adds or updates a suppression entry in `suppressed.csv` and, when a store is supplied,
 * immediately hides the matching work in the database.
 */
export async function suppressWork(options: {
  target: string;
  reason: string;
  csvPath?: string;
  store?: Store | null;
  date?: string;
}): Promise<SuppressResult> {
  const key = normalizeSuppressionKey(options.target);
  const reason = options.reason.trim();
  if (reason === '') throw new Error('Suppression reason must not be empty (--reason "...")');
  const date = options.date ?? todayIso();
  const csvPath = options.csvPath ?? DEFAULT_SUPPRESSED_PATH;

  const work = options.store ? await findMatchingWork(options.store, key) : null;
  const workKeys = allKeysOf(work, key);

  const rows = readExistingRows(csvPath);
  const existingIndex = rows.findIndex((row) => workKeys.has(row.doi_or_id));
  let action: 'added' | 'updated';
  if (existingIndex >= 0) {
    rows[existingIndex] = { doi_or_id: rows[existingIndex]!.doi_or_id, reason, date };
    action = 'updated';
  } else {
    rows.push({ doi_or_id: key, reason, date });
    action = 'added';
  }
  writeFileSync(csvPath, formatSuppressions(rows), 'utf8');

  if (options.store && work) {
    await options.store.setWorkSuppression(work.id, reason);
  }
  return { key, action, matchedWorkId: work?.id ?? null };
}

/**
 * Removes a suppression entry from `suppressed.csv` (matching by DOI, alternate DOI, or work id)
 * and, when a store is supplied, immediately restores visibility in the database.
 */
export async function unsuppressWork(options: {
  target: string;
  csvPath?: string;
  store?: Store | null;
}): Promise<UnsuppressResult> {
  const key = normalizeSuppressionKey(options.target);
  const csvPath = options.csvPath ?? DEFAULT_SUPPRESSED_PATH;

  const work = options.store ? await findMatchingWork(options.store, key) : null;
  const workKeys = allKeysOf(work, key);

  const rows = readExistingRows(csvPath);
  const removedKeys = rows.filter((row) => workKeys.has(row.doi_or_id)).map((row) => row.doi_or_id);
  if (removedKeys.length === 0) {
    throw new Error(`Not suppressed in ${csvPath}: ${key}`);
  }

  const remaining = rows.filter((row) => !workKeys.has(row.doi_or_id));
  writeFileSync(csvPath, formatSuppressions(remaining), 'utf8');

  if (options.store && work) {
    await options.store.setWorkSuppression(work.id, null);
  }
  return { removedKeys, matchedWorkId: work?.id ?? null };
}

export function parseSuppressArgs(args: string[]): { target: string; reason: string } {
  let target = '';
  let reason = '';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--reason') {
      reason = args[++i] ?? '';
    } else if (arg.startsWith('--reason=')) {
      reason = arg.slice('--reason='.length);
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (target === '') {
      target = arg;
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  if (target.trim() === '' || reason.trim() === '') {
    throw new Error('Usage: pnpm admin suppress <doi|id> --reason "..."');
  }
  return { target, reason };
}

export function parseUnsuppressArgs(args: string[]): { target: string } {
  if (args.length !== 1 || args[0]!.startsWith('-')) {
    throw new Error('Usage: pnpm admin unsuppress <doi|id>');
  }
  return { target: args[0]! };
}

async function withOptionalStore<T>(run: (store: Store | null) => Promise<T>): Promise<T> {
  let store: Store;
  try {
    store = await openStore();
  } catch (error) {
    if (error instanceof Error && error.message.includes('Cannot open the data store')) {
      return run(null);
    }
    throw error;
  }
  try {
    return await run(store);
  } finally {
    await store.close();
  }
}

/** `pnpm admin suppress <doi|id> --reason "..."` */
export async function suppressCommand(args: string[]): Promise<void> {
  const { target, reason } = parseSuppressArgs(args);
  const result = await withOptionalStore((store) => suppressWork({ target, reason, store }));
  const verb = result.action === 'added' ? 'Suppressed' : 'Updated suppression for';
  const dbNote = result.matchedWorkId
    ? `and hid work ${result.matchedWorkId} in the local store`
    : '(no matching work in local store)';
  console.log(`${verb} ${result.key} in ${DEFAULT_SUPPRESSED_PATH} ${dbNote}.`);
  console.log('Commit data/decisions/suppressed.csv and rebuild the web site to apply.');
}

/** `pnpm admin unsuppress <doi|id>` */
export async function unsuppressCommand(args: string[]): Promise<void> {
  const { target } = parseUnsuppressArgs(args);
  const result = await withOptionalStore((store) => unsuppressWork({ target, store }));
  const dbNote = result.matchedWorkId
    ? `and restored work ${result.matchedWorkId} in the local store`
    : '(no matching work in local store)';
  console.log(
    `Removed ${result.removedKeys.join(', ')} from ${DEFAULT_SUPPRESSED_PATH} ${dbNote}.`,
  );
  console.log('Commit data/decisions/suppressed.csv and rebuild the web site to apply.');
}
