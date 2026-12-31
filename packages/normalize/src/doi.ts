const URL_PREFIX = /^(?:https?:\/\/)?(?:dx\.|www\.)?doi\.org\//i;
const LABEL_PREFIX = /^(?:doi\s*[:=]?\s*|info:doi\/)(?=https?:|10\.|(?:dx\.|www\.)?doi\.org)/i;
const INVISIBLE = /[\u00ad\u200b-\u200f\u2060\ufeff]/g;
const DOI = /^10\.\d{4,9}(?:\.\d+)*\/\S+$/;

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Returns the DOI trimmed, lowercased and without a resolver prefix, or null when the
 * value is not a DOI. Work ids are derived from this value, so changing the result for
 * an already published DOI breaks its URL.
 */
export function normalizeDoi(value: string): string | null {
  let doi = value.replace(INVISIBLE, '').trim().replace(LABEL_PREFIX, '');
  if (URL_PREFIX.test(doi)) doi = decode(doi.replace(URL_PREFIX, ''));
  doi = doi
    .trim()
    .replace(/[.,;]+$/, '')
    .toLowerCase();
  return DOI.test(doi) ? doi : null;
}
