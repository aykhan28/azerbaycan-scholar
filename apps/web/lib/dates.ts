import type { Locale } from './i18n.ts';

/** "2024-05-03", "2024-05" or "2024" as text, as exact as the date is known. */
export function formatDate(date: string, locale: Locale): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month) return date;
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    ...(day ? { day: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day ?? 1)));
}

/** The publication date to cite. Works without one have at least a year. */
export function publicationDate(work: {
  datePublishedOnline: string | null;
  datePublishedPrint: string | null;
  pubYear: number | null;
}): string | null {
  return work.datePublishedPrint ?? work.datePublishedOnline ?? (work.pubYear?.toString() || null);
}
