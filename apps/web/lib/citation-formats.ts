export interface CitationStyle {
  id: string;
  /** Name of the style, the same in every interface language. */
  label: string;
  /** File in `csl/`. */
  file: string;
  locale: 'en-US' | 'ru-RU';
  numbered: boolean;
}

/** The locale that comes with Citation.js mixes English terms into GOST citations. */
export const RUSSIAN_LOCALE = 'locales-ru-RU.xml';

export const CITATION_STYLES: CitationStyle[] = [
  { id: 'apa', label: 'APA', file: 'apa.csl', locale: 'en-US', numbered: false },
  {
    id: 'mla',
    label: 'MLA',
    file: 'modern-language-association.csl',
    locale: 'en-US',
    numbered: false,
  },
  {
    id: 'chicago',
    label: 'Chicago',
    file: 'chicago-author-date.csl',
    locale: 'en-US',
    numbered: false,
  },
  {
    id: 'harvard',
    label: 'Harvard',
    file: 'harvard-cite-them-right.csl',
    locale: 'en-US',
    numbered: false,
  },
  {
    id: 'gost',
    label: 'GOST R 7.0.5',
    file: 'gost-r-7-0-5-2008.csl',
    locale: 'ru-RU',
    numbered: true,
  },
];
