const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  hellip: '…',
};

function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (entity, decimal, hex, name) => {
    if (name !== undefined) return ENTITIES[name.toLowerCase()] ?? entity;
    const code = decimal === undefined ? parseInt(hex, 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

const BLOCK_TAG =
  /<\/?(?:[a-z]+:)?(?:p|sec|title|list|list-item|break|br|div|disp-formula)\b[^>]*>/gi;
const ABSTRACT_HEADING =
  /<((?:[a-z]+:)?title)\b[^>]*>\s*(?:abstract|summary|annotation|xülasə|annotasiya|özet|аннотация|резюме)\s*[.:]?\s*<\/\1>/giu;

/** Turns a Crossref abstract (JATS XML) into plain text, one line per paragraph. */
export function jatsToText(jats: string): string {
  const text = jats
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<((?:[a-z]+:)?(?:tex-math|annotation))\b[^>]*>[^]*?<\/\1>/gi, '')
    .replace(ABSTRACT_HEADING, '')
    .replace(/\s+/g, ' ')
    .replace(BLOCK_TAG, '\n')
    // Only real tags: a bare "<" as in "p < 0.05" is not followed by a letter or slash.
    .replace(/<\/?[a-z][^<>]*>/gi, '');
  // Some publishers escape twice, so "&amp;lt;" has to become "<".
  return decodeEntities(decodeEntities(text))
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
    .join('\n');
}

/** Rebuilds the text of an OpenAlex `abstract_inverted_index` (word to positions). */
export function invertedIndexToText(index: Record<string, number[]> | null | undefined): string {
  return Object.entries(index ?? {})
    .flatMap(([word, positions]) => positions.map((position) => ({ word, position })))
    .sort((a, b) => a.position - b.position)
    .map(({ word }) => word)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
