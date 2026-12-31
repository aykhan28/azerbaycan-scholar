import { isValidIssn, slugify, titleKey } from '../packages/normalize/src/index.ts';
import type { SourceInput } from '../packages/store/src/index.ts';

export type Cell = string | number | boolean | Date | null;

export interface Sheet {
  name: string;
  /** Country of every journal in the sheet, or null when the note column states it. */
  country: string | null;
  /** All rows, starting with the header. */
  rows: Cell[][];
}

export type IssueType =
  | 'invalid_issn'
  | 'shared_issn'
  | 'possible_duplicate'
  | 'repeated_name'
  | 'unmapped_harvest_method'
  | 'unmapped_platform'
  | 'unmapped_aak_value'
  | 'unverified_doi_prefix'
  | 'unknown_country'
  | 'uncertain_country'
  | 'unmapped_note'
  | 'csv_row_not_in_inventory';

export interface Issue {
  type: IssueType;
  /** Sheet and Excel row number, or `sources.csv`. */
  location: string;
  id: string;
  name: string;
  detail: string;
}

const COLUMNS = {
  name: 'Ad (orijinal)',
  nameLatin: 'Ad (Latin/İngilizce, OpenAlex)',
  issns: 'ISSN / eISSN',
  publisher: 'Yayıncı / kurum',
  aakFields: 'Alan (AAK)',
  homepage: 'Web sitesi',
  platform: 'Platform',
  doiPrefix: 'Crossref DOI öneki',
  azWorks: 'OpenAlex: Azerbaycanca makale',
  doiWorks: "OpenAlex: DOI'li makale",
  aakRecognized: 'AAK tanıyor mu',
  harvestMethod: 'Toplama yöntemi (öneri)',
  note: 'Not',
} as const;

const HARVEST_METHODS = new Map<string, SourceInput['harvestMethod']>([
  ['Otomatik (Crossref/OpenAlex)', 'openalex_crossref'],
  ['Otomatik olabilir (OAI-PMH)', 'oai_pmh'],
  ['Kazıma / manuel', 'manual'],
]);

const PLATFORMS = new Map<string, SourceInput['platform']>([
  ['', 'unknown'],
  // "Own site / unknown": the inventory did not determine the platform.
  ['Kendi sitesi / bilinmiyor', 'unknown'],
  ['Kendi sitesi (Jomard)', 'own_site'],
  ['OJS (adres yapısına göre)', 'ojs'],
  ['OJS (AMEA DergiPark platformu)', 'ojs'],
  ['OJS 3.4 (UNEC)', 'ojs'],
]);

const COUNTRY_UNCLEAR_NOTE = 'AAK sayfasında ülke belirsiz';

type Field = keyof typeof COLUMNS;

interface Draft {
  location: string;
  source: Omit<SourceInput, 'id'>;
  duplicateKey: string | null;
  issues: Omit<Issue, 'location' | 'id' | 'name'>[];
}

function readRows(sheet: Sheet): { location: string; fields: Record<Field, string> }[] {
  const [header = [], ...rows] = sheet.rows;
  const indexes = Object.entries(COLUMNS).map(([field, title]) => {
    const index = header.indexOf(title);
    if (index === -1) throw new Error(`Sheet "${sheet.name}" has no column "${title}"`);
    return [field, index] as const;
  });
  return rows.flatMap((row, rowIndex) => {
    const fields = Object.fromEntries(
      indexes.map(([field, index]) => [field, String(row[index] ?? '').trim()]),
    ) as Record<Field, string>;
    const empty = Object.values(fields).every((value) => value === '');
    return empty ? [] : [{ location: `${sheet.name}, row ${rowIndex + 2}`, fields }];
  });
}

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

function toDraft(sheet: Sheet, location: string, fields: Record<Field, string>): Draft {
  const issues: Draft['issues'] = [];
  const notes: string[] = [];

  const issns: string[] = [];
  for (const issn of splitList(fields.issns)) {
    if (isValidIssn(issn)) {
      issns.push(issn);
    } else {
      issues.push({ type: 'invalid_issn', detail: issn });
      notes.push(`Invalid ISSN in the inventory: ${issn}`);
    }
  }

  let harvestMethod = HARVEST_METHODS.get(fields.harvestMethod);
  if (!harvestMethod) {
    harvestMethod = 'manual';
    issues.push({ type: 'unmapped_harvest_method', detail: fields.harvestMethod });
    notes.push(`Inventory harvest method: ${fields.harvestMethod}`);
  }

  let platform = PLATFORMS.get(fields.platform);
  if (!platform) {
    platform = 'unknown';
    issues.push({ type: 'unmapped_platform', detail: fields.platform });
    notes.push(`Inventory platform: ${fields.platform}`);
  }

  const doiPrefix = /^10\.\d{4,9}$/.test(fields.doiPrefix) ? fields.doiPrefix : null;
  if (doiPrefix === null && fields.doiPrefix !== '') {
    issues.push({ type: 'unverified_doi_prefix', detail: fields.doiPrefix });
  }

  if (fields.aakRecognized !== 'Evet' && fields.aakRecognized !== 'Hayır') {
    issues.push({ type: 'unmapped_aak_value', detail: fields.aakRecognized });
  }

  let country = sheet.country;
  const statedCountry = /^Ülke: (.+)$/.exec(fields.note)?.[1];
  if (country === null && statedCountry !== undefined && /^[A-Z]{2}$/.test(statedCountry)) {
    country = statedCountry;
  } else if (country === null) {
    issues.push({ type: 'unknown_country', detail: fields.note });
  } else if (fields.note === COUNTRY_UNCLEAR_NOTE) {
    issues.push({ type: 'uncertain_country', detail: fields.note });
    notes.push('Country is not clear on the AAK page');
  } else if (fields.note !== '') {
    issues.push({ type: 'unmapped_note', detail: fields.note });
    notes.push(fields.note);
  }

  const hasCounts = fields.azWorks !== '' && fields.doiWorks !== '';
  return {
    location,
    issues,
    duplicateKey: hasCounts
      ? JSON.stringify([titleKey(fields.name), fields.azWorks, fields.doiWorks])
      : null,
    source: {
      type: 'journal',
      nameOriginal: fields.name,
      nameLatin: fields.nameLatin || null,
      publisher: fields.publisher || null,
      country,
      issns,
      doiPrefix,
      openalexSourceId: null,
      homepageUrl: fields.homepage || null,
      platform,
      oaiEndpoint: null,
      aakRecognized: fields.aakRecognized === 'Evet',
      aakFields: splitList(fields.aakFields),
      harvestMethod,
      active: true,
      notes: notes.length > 0 ? notes.join('. ') : null,
    },
  };
}

function groupBy<T>(items: T[], keysOf: (item: T) => string[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    for (const key of keysOf(item)) groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}

function flagRepeats(drafts: Draft[]): void {
  for (const [issn, group] of groupBy(drafts, (draft) => draft.source.issns)) {
    if (group.length < 2) continue;
    const detail = `${issn}: ${group.map((draft) => draft.location).join(' | ')}`;
    for (const draft of group) draft.issues.push({ type: 'shared_issn', detail });
  }
  for (const group of groupBy(drafts, (draft) => [titleKey(draft.source.nameOriginal)]).values()) {
    if (group.length < 2) continue;
    const detail = group
      .map((draft) => `${draft.location} (${draft.source.issns.join(', ') || 'no ISSN'})`)
      .join(' | ');
    for (const draft of group) draft.issues.push({ type: 'repeated_name', detail });
  }
  for (const group of groupBy(drafts, (draft) =>
    draft.duplicateKey === null ? [] : [draft.duplicateKey],
  ).values()) {
    if (group.length < 2) continue;
    for (const draft of group) {
      const others = group
        .filter((other) => other !== draft)
        .map((other) => other.source.issns.join(', ') || other.location)
        .join('; ');
      const detail = `Possible duplicate of ${others}: same name and work counts in the inventory`;
      draft.issues.push({ type: 'possible_duplicate', detail });
      draft.source.notes = [draft.source.notes, detail].filter(Boolean).join('. ');
    }
  }
}

/**
 * Finds the existing CSV row of each draft: by ISSN, or by name and publisher when at least
 * one side has no ISSN. A key that fits several rows is not used.
 */
function matchExisting(drafts: Draft[], existing: SourceInput[]): Map<Draft, SourceInput> {
  const matches = new Map<Draft, SourceInput>();
  const free = new Set(existing);

  for (const draft of drafts) {
    const candidates = [...free].filter((row) =>
      row.issns.some((issn) => draft.source.issns.includes(issn)),
    );
    const [match] = candidates;
    if (match && candidates.length === 1) {
      matches.set(draft, match);
      free.delete(match);
    }
  }

  const nameKey = (source: Omit<SourceInput, 'id'>) =>
    JSON.stringify([source.nameOriginal, source.publisher]);
  const openDrafts = drafts.filter((draft) => !matches.has(draft));
  const draftsByName = groupBy(openDrafts, (draft) => [nameKey(draft.source)]);
  const rowsByName = groupBy([...free], (row) => [nameKey(row)]);
  for (const [key, [draft, ...otherDrafts]] of draftsByName) {
    const [match, ...otherRows] = rowsByName.get(key) ?? [];
    if (!draft || !match || otherDrafts.length > 0 || otherRows.length > 0) continue;
    if (draft.source.issns.length > 0 && match.issns.length > 0) continue;
    matches.set(draft, match);
  }
  return matches;
}

/**
 * Turns the inventory sheets into sources. `existing` is the current sources.csv: it owns the
 * ids, the OpenAlex ids, the OAI endpoints and the active flags; everything else comes from the
 * inventory. Rows of `existing` that the inventory does not have are kept at the end.
 */
export function buildSources(
  sheets: Sheet[],
  existing: SourceInput[],
): { sources: SourceInput[]; issues: Issue[] } {
  const drafts = sheets.flatMap((sheet) =>
    readRows(sheet).map(({ location, fields }) => toDraft(sheet, location, fields)),
  );
  flagRepeats(drafts);

  const matches = matchExisting(drafts, existing);
  const usedIds = new Set(existing.map((row) => row.id));
  const newId = (source: Omit<SourceInput, 'id'>): string => {
    const base = slugify(source.nameLatin ?? source.nameOriginal);
    if (base === '') throw new Error(`Cannot make an id from "${source.nameOriginal}"`);
    let id = base;
    for (let suffix = 2; usedIds.has(id); suffix++) id = `${base}-${suffix}`;
    usedIds.add(id);
    return id;
  };

  const issues: Issue[] = [];
  const sources = drafts.map((draft): SourceInput => {
    const match = matches.get(draft);
    const id = match?.id ?? newId(draft.source);
    for (const issue of draft.issues) {
      issues.push({ ...issue, location: draft.location, id, name: draft.source.nameOriginal });
    }
    return {
      id,
      ...draft.source,
      openalexSourceId: match?.openalexSourceId ?? null,
      oaiEndpoint: match?.oaiEndpoint ?? null,
      active: match?.active ?? true,
    };
  });

  const matched = new Set(matches.values());
  for (const row of existing) {
    if (matched.has(row)) continue;
    sources.push(row);
    issues.push({
      type: 'csv_row_not_in_inventory',
      location: 'sources.csv',
      id: row.id,
      name: row.nameOriginal,
      detail: 'Kept unchanged',
    });
  }
  return { sources, issues };
}
