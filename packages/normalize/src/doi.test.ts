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
    'DOI 10.36719/2663-4619/65/12-16',
    'DOI: https://doi.org/10.36719/2663-4619/65/12-16',
    'doi.org/10.36719/2663-4619/65/12-16',
    'info:doi/10.36719/2663-4619/65/12-16',
    'https://doi.org/10.36719%2F2663-4619%2F65%2F12-16',
    '10.36719/2663-4619/65/12-16.',
    '\u200b10.36719/2663-4619/65/12-16',
  ])('normalizes %j', (value) => {
    expect(normalizeDoi(value)).toBe('10.36719/2663-4619/65/12-16');
  });

  it('keeps brackets and percent signs that belong to the DOI', () => {
    expect(normalizeDoi('10.69682/arti.2025.92(2).43-52')).toBe('10.69682/arti.2025.92(2).43-52');
    expect(normalizeDoi('10.1016/0031-9155(82)')).toBe('10.1016/0031-9155(82)');
    expect(normalizeDoi('10.1234/a%2Fb')).toBe('10.1234/a%2fb');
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
