import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyFieldOverrides, parseSourceOverrides } from './source-overrides.ts';
import { parseSourcesCsv } from './sources-csv.ts';

const csv = readFileSync(join(import.meta.dirname, '../../../data/sources.csv'), 'utf8');
const source = parseSourcesCsv(csv)[0]!;
const parse = (...rows: string[]) => parseSourceOverrides(['id,field,value', ...rows].join('\n'));

describe('source overrides', () => {
  it('sets typed values, clears with an empty value and skips other sources', () => {
    const overrides = parse(
      `${source.id},active,false`,
      `${source.id},aak_fields,Tarix; Filologiya`,
      `${source.id},publisher,`,
      'other,notes,x',
    );
    expect(applyFieldOverrides(source, overrides)).toEqual({
      ...source,
      active: false,
      aakFields: ['Tarix', 'Filologiya'],
      publisher: null,
    });
  });

  it('rejects unknown fields, repeated entries and invalid values', () => {
    expect(() => parse('a,colour,red')).toThrow();
    expect(() => parse('a,notes,x', 'a,notes,y')).toThrow('given twice');
    expect(() => applyFieldOverrides(source, parse(`${source.id},issns,1234-5678`))).toThrow(
      'Invalid ISSN',
    );
  });
});
