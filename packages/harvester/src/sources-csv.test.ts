import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatSourcesCsv, parseSourcesCsv } from './sources-csv.ts';

const committed = readFileSync(join(import.meta.dirname, '../../../data/sources.csv'), 'utf8');
const [header = '', firstRow = ''] = committed.split('\n');

describe('sources CSV', () => {
  it('accepts the committed file and writes it back unchanged', () => {
    expect(formatSourcesCsv(parseSourcesCsv(committed))).toBe(committed);
  });

  it('names the line and column of invalid values', () => {
    const invalid = firstRow.replace('2224-9257', '2224-9258').replace(',journal,', ',magazine,');
    expect(() => parseSourcesCsv(`${header}\n${invalid}\n`)).toThrow(
      /line 2, type[^]*line 2, issns/,
    );
  });

  it('rejects a repeated id', () => {
    expect(() => parseSourcesCsv(`${header}\n${firstRow}\n${firstRow}\n`)).toThrow(
      'is already used on line 2',
    );
  });
});
