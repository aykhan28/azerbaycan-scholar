export interface PartialDate {
  year: number;
  month: number | null;
  day: number | null;
  /** ISO `YYYY-MM-DD`, or null when the source does not give the day. */
  date: string | null;
}

/** The date as far as it is known: `YYYY-MM-DD`, `YYYY-MM` or `YYYY`. */
export function isoDate({ year, month, date }: PartialDate): string {
  return date ?? (month === null ? String(year) : `${year}-${String(month).padStart(2, '0')}`);
}

/**
 * Reads the first date of a Crossref date object. Missing or impossible parts stay null; they
 * are never filled in.
 */
export function parseDateParts(
  value: { 'date-parts'?: (number | null)[][] } | null | undefined,
): PartialDate | null {
  const [year, month, day] = value?.['date-parts']?.[0] ?? [];
  if (!Number.isInteger(year) || year == null || year < 1000 || year > 9999) return null;
  if (!Number.isInteger(month) || month == null || month < 1 || month > 12) {
    return { year, month: null, day: null, date: null };
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (!Number.isInteger(day) || day == null || day < 1 || day > daysInMonth) {
    return { year, month, day: null, date: null };
  }
  const pad = (part: number) => String(part).padStart(2, '0');
  return { year, month, day, date: `${year}-${pad(month)}-${pad(day)}` };
}
