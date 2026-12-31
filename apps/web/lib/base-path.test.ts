import { describe, expect, it } from 'vitest';
import { resolveBasePath } from './base-path.ts';

describe('resolveBasePath', () => {
  it('uses the GitHub Pages path when the variable is unset', () => {
    expect(resolveBasePath(undefined)).toBe('/azerbaycan-scholar');
  });

  it('serves from the domain root when the variable is empty or a slash', () => {
    expect(resolveBasePath('')).toBe('');
    expect(resolveBasePath('/')).toBe('');
  });

  it('normalizes leading and trailing slashes', () => {
    expect(resolveBasePath('preview/')).toBe('/preview');
    expect(resolveBasePath('/a/b/')).toBe('/a/b');
  });
});
