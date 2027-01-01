import { azLowerCase, toAscii } from '@azerbaycan-scholar/normalize';
import type { Source } from '@azerbaycan-scholar/store';

export interface SourceListItem {
  id: string;
  nameOriginal: string;
  nameLatin: string | null;
  publisher: string | null;
  country: string | null;
  issns: string[];
  aakRecognized: boolean;
  aakFields: string[];
  workCount: number;
}

export function toSourceListItem(source: Source, workCount: number): SourceListItem {
  return {
    id: source.id,
    nameOriginal: source.nameOriginal,
    nameLatin: source.nameLatin,
    publisher: source.publisher,
    country: source.country,
    issns: source.issns,
    aakRecognized: source.aakRecognized,
    aakFields: source.aakFields,
    workCount,
  };
}

/** Distinct AAK fields across sources, sorted by source count descending then alphabetically. */
export function collectAakFields(items: SourceListItem[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const field of item.aakFields) {
      counts.set(field, (counts.get(field) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'az'));
}

export function filterSources(
  items: SourceListItem[],
  options: { aakField?: string; query?: string; onlyWithWorks?: boolean },
): SourceListItem[] {
  const field = options.aakField?.trim() ?? '';
  const rawQuery = options.query?.trim() ?? '';
  const lowerQuery = azLowerCase(rawQuery);
  const asciiQueryA = toAscii(lowerQuery, 'a');
  const asciiQueryE = toAscii(lowerQuery, 'e');

  return items.filter((item) => {
    if (options.onlyWithWorks && item.workCount === 0) return false;
    if (field !== '' && !item.aakFields.includes(field)) return false;
    if (lowerQuery !== '') {
      const haystack = [item.nameOriginal, item.nameLatin, item.publisher, ...item.issns]
        .filter((part): part is string => Boolean(part))
        .join(' ');
      const lowerHaystack = azLowerCase(haystack);
      if (
        !lowerHaystack.includes(lowerQuery) &&
        !toAscii(lowerHaystack, 'a').includes(asciiQueryA) &&
        !toAscii(lowerHaystack, 'e').includes(asciiQueryE)
      ) {
        return false;
      }
    }
    return true;
  });
}

/** Allows only http/https journal homepages and never links to a PDF file. */
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (/\.pdf(?:$|[?#&])|\/pdf\/?$/i.test(trimmed)) return null;
  return URL.canParse(trimmed) ? trimmed : null;
}
