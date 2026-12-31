import { describe, expect, it } from 'vitest';
import { query } from './query.ts';

const texts = (text: string) => query(text).map((variant) => variant.text);

describe('query', () => {
  it('lists the variants of a Latin query', () => {
    expect(query('  Məmmədov  İlham ')).toEqual([
      { kind: 'original', text: 'Məmmədov İlham' },
      { kind: 'lowercase', text: 'məmmədov ilham' },
      { kind: 'ascii', text: 'mammadov ilham' },
      { kind: 'ascii', text: 'memmedov ilham' },
      { kind: 'cyrillic', text: 'мәммәдов илһам' },
      { kind: 'nameKey', text: 'mamadov ilgam' },
    ]);
  });

  it('lists the variants of a Russian query', () => {
    expect(query('Мамедов')).toEqual([
      { kind: 'original', text: 'Мамедов' },
      { kind: 'lowercase', text: 'мамедов' },
      { kind: 'latin', text: 'mamedov' },
      { kind: 'nameKey', text: 'mamadov' },
    ]);
  });

  it.each([
    ['Мамедов', 'Məmmədov'],
    ['mamedov', 'Məmmədov'],
    ['mammadov', 'Məmmədov'],
    ['azerbaycan', 'Azərbaycan'],
    ['Азәрбајҹан', 'Azərbaycan'],
    ['sәnaye', 'SƏNAYE'],
  ])('lets the query %s meet the indexed %s', (typed, indexed) => {
    const index = new Set(texts(indexed));
    expect(texts(typed).some((text) => index.has(text))).toBe(true);
  });

  it('returns nothing for blank text', () => {
    expect(query('  ')).toEqual([]);
  });
});
