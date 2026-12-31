import { join } from 'node:path';
import { readSheet } from 'read-excel-file/node';
import type { Cell, Sheet } from './inventory.ts';

const WORKBOOK = join(
  import.meta.dirname,
  '../data/inventory/azerbaycan-dergi-kongre-envanteri.xlsx',
);

/** Reads the two journal sheets. The workbook is never written. */
export async function readInventory(): Promise<Sheet[]> {
  const read = async (name: string, country: string | null): Promise<Sheet> => ({
    name,
    country,
    rows: (await readSheet(WORKBOOK, name)) as Cell[][],
  });
  return [await read('Dergiler (Azerbaycan)', 'AZ'), await read('Yurtdışı (az makaleli)', null)];
}
