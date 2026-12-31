import raw from '../fixtures/raw.json' with { type: 'json' };
import works from '../fixtures/works.json' with { type: 'json' };

/**
 * Real records from the OpenAlex and Crossref APIs, for tests only. `language` was labelled by
 * reading title and abstract; `unclear` marks works whose own language they do not show.
 * Abstracts are cut to 400 characters and e-mail addresses are removed.
 */
export interface LabelledWork {
  id: string;
  /** Rules were tuned on `development`; `check` was labelled afterwards. */
  set: 'development' | 'check';
  language: 'az' | 'tr' | 'ru' | 'en' | 'other' | 'unclear';
  openalexLanguage: string | null;
  title: string;
  abstract: string;
  authors: string[];
}

export const labelledWorks = works as LabelledWork[];
export const rawRecords = raw;
