import { azLowerCase, fixMixedScript } from './letters.ts';

/**
 * Reduces a title to lowercase letters and digits separated by single spaces, with
 * Azerbaijani casing (İ→i, I→ı). Ids of works without a DOI are derived from this value,
 * so its output must stay the same once such works are published.
 */
export function titleKey(title: string): string {
  return azLowerCase(fixMixedScript(title.normalize('NFKC')))
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}
