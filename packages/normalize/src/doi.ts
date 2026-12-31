const RESOLVER_PREFIX = /^(?:https?:\/\/(?:dx\.|www\.)?doi\.org\/|doi:)\s*/i;
const DOI = /^10\.\d{4,9}(?:\.\d+)*\/\S+$/;

/**
 * Returns the DOI trimmed, lowercased and without a resolver prefix, or null when the
 * value is not a DOI. Work ids are derived from this value, so changing the result for
 * an already published DOI breaks its URL.
 */
export function normalizeDoi(value: string): string | null {
  const doi = value.trim().replace(RESOLVER_PREFIX, '').toLowerCase();
  return DOI.test(doi) ? doi : null;
}
