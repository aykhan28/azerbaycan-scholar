import { describe, expect, it } from 'vitest';
import { normalizeDoi } from './doi.ts';

describe('normalizeDoi', () => {
  it.each([
    '10.36719/2663-4619/65/12-16',
    '  10.36719/2663-4619/65/12-16\n',
    'https://doi.org/10.36719/2663-4619/65/12-16',
    'http://dx.doi.org/10.36719/2663-4619/65/12-16',
    'HTTPS://DOI.ORG/10.36719/2663-4619/65/12-16',
    'doi: 10.36719/2663-4619/65/12-16',
  ])('normalizes %j', (value) => {
    expect(normalizeDoi(value)).toBe('10.36719/2663-4619/65/12-16');
  });

  it('lowercases the suffix', () => {
    expect(normalizeDoi('10.30546/AbC.2024')).toBe('10.30546/abc.2024');
  });

  it.each(['', '   ', '10.36719', '2663-4619', 'https://example.org/10.36719/x', '10.36719/a b'])(
    'rejects %j',
    (value) => {
      expect(normalizeDoi(value)).toBeNull();
    },
  );
});
