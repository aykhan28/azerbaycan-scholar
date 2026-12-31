import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CITATION_STYLES, RUSSIAN_LOCALE } from '../../../lib/citation-formats.ts';

const FILES = [...CITATION_STYLES.map(({ file }) => file), RUSSIAN_LOCALE];

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return FILES.map((file) => ({ file }));
}

/** The vendored CSL styles, loaded by the citation box. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!FILES.includes(file)) return new Response(null, { status: 404 });
  return new Response(await readFile(join(process.cwd(), 'csl', file), 'utf8'), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
