import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CITATION_STYLES } from './citation-formats.ts';
import { formatStyle } from './citations.ts';
import type { CitationItem } from './work-metadata.ts';

const APA_STYLE = CITATION_STYLES[0]!;
let apaXml: string | undefined;

function readApaXml(): string {
  const fromCwd = join(process.cwd(), 'csl', APA_STYLE.file);
  if (existsSync(fromCwd)) return readFileSync(fromCwd, 'utf8');
  return readFileSync(new URL(`../csl/${APA_STYLE.file}`, import.meta.url), 'utf8');
}

/**
 * Formats the default APA citation at build time so work pages display a citation immediately
 * without JavaScript and without downloading citation-js or CSL files on initial load.
 */
export function formatDefaultApa(item: CitationItem): string {
  apaXml ??= readApaXml();
  return formatStyle(item, APA_STYLE, apaXml);
}
