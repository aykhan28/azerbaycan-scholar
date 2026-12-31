import { Cite, plugins } from '@citation-js/core';
import '@citation-js/plugin-bibtex';
import '@citation-js/plugin-csl';
import '@citation-js/plugin-ris';
import type { CitationStyle } from './citation-formats.ts';
import type { CitationItem } from './work-metadata.ts';

// ASCII output drops ə and all Cyrillic letters.
Object.assign(plugins.config.get('@bibtex').format, { asciiOnly: false, useIdAsLabel: true });

/** Replaces the Russian terms; to be called before the first GOST citation. */
export function setRussianLocale(localeXml: string): void {
  plugins.config.get('@csl').locales.set('ru-RU', localeXml);
}

/** Formats a citation as plain text with a CSL style. There is no Azerbaijani CSL locale. */
export function formatStyle(item: CitationItem, style: CitationStyle, styleXml: string): string {
  const { styles } = plugins.config.get('@csl');
  const template = `vendored-${style.id}`;
  if (!styles.has(template)) styles.add(template, styleXml);
  const text: string = new Cite(item).format('bibliography', {
    template,
    lang: style.locale,
    format: 'text',
  });
  return (
    text
      .trim()
      // GOST numbers its lists; a single citation has no number.
      .replace(/^1\.\s*/, style.numbered ? '' : '$&')
      // Harvard's guess for articles without volume and pages. Everything here is published.
      .replace(' [in press]', '')
  );
}

export function formatBibtex(item: CitationItem): string {
  // BibTeX months have no day.
  const date = item.issued?.['date-parts'][0]?.slice(0, 2);
  const issued = date && { 'date-parts': [date] };
  const text: string = new Cite({ ...item, ...(issued && { issued }) }).format('bibtex');
  // Citation.js protects capitals letter by letter and breaks words at ə; protect the whole title.
  const title = (_line: string, start: string, value: string) =>
    `${start}{{${value.replace(/(?<!\\)[{}]/g, '')}}},`;
  return `${text.trim().replace(/^(\s*title = )\{(.*)\},$/m, title)}\n`;
}

export function formatRis(item: CitationItem): string {
  const text: string = new Cite(item).format('ris');
  return `${text
    .trim()
    .replace(/^SP {2}- (\S+?)[-–](\S+)$/m, 'SP  - $1\nEP  - $2')
    // The end mark keeps its trailing space.
    .replace(/^ER {2}-$/m, 'ER  - ')}\n`;
}
