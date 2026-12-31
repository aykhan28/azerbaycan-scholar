import { describe, expect, it } from 'vitest';
import { parseDateParts } from './date-parts.ts';
import { rawRecords } from './fixtures.ts';

const parse = (...parts: (number | null)[]) => parseDateParts({ 'date-parts': [parts] });

describe('parseDateParts', () => {
  it('reads a real Crossref date', () => {
    expect(parseDateParts(rawRecords.crossref[0]?.issued)?.date).toBe('2020-07-05');
  });

  it('keeps what is known of a partial date and invents nothing', () => {
    expect(parse(2021)).toEqual({ year: 2021, month: null, day: null, date: null });
    expect(parse(2021, 4)).toEqual({ year: 2021, month: 4, day: null, date: null });
    expect(parse(2021, 4, 9)).toEqual({ year: 2021, month: 4, day: 9, date: '2021-04-09' });
  });

  it('drops impossible parts', () => {
    expect(parse(2021, 13, 1)).toEqual({ year: 2021, month: null, day: null, date: null });
    expect(parse(2021, 2, 29)).toEqual({ year: 2021, month: 2, day: null, date: null });
    expect(parse(2024, 2, 29)?.date).toBe('2024-02-29');
  });

  it.each([[[null]], [[]], [[0]], [[21, 4, 9]]])('returns null for %j', (parts) => {
    expect(parse(...parts)).toBeNull();
    expect(parseDateParts(null)).toBeNull();
  });
});
