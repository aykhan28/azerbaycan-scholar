import { createHash } from 'node:crypto';
import { normalizeDoi, titleKey } from '@azerbaycan-scholar/normalize';

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
const ID_LENGTH = 12;

export interface WorkIdentity {
  doi: string | null;
  openalexId: string | null;
  sourceId: string;
  title: string;
  pubYear: number | null;
}

function base32(bytes: Uint8Array): string {
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += BASE32.charAt((buffer >> bits) & 31);
    }
    buffer &= (1 << bits) - 1;
  }
  return bits > 0 ? output + BASE32.charAt((buffer << (5 - bits)) & 31) : output;
}

/**
 * The string a work id is hashed from: the DOI, else the OpenAlex id, which does not change when
 * a title is corrected, else source, title and year.
 */
export function workIdKey(work: WorkIdentity): string {
  if (work.doi !== null) {
    const doi = normalizeDoi(work.doi);
    if (doi === null) throw new Error(`Not a valid DOI: ${JSON.stringify(work.doi)}`);
    return doi;
  }
  if (work.openalexId !== null) {
    if (!/^W\d+$/.test(work.openalexId)) {
      throw new Error(`Not a valid OpenAlex id: ${JSON.stringify(work.openalexId)}`);
    }
    return `openalex:${work.openalexId}`;
  }
  const title = titleKey(work.title);
  if (title === '') throw new Error('A work without a DOI needs a title to get an id');
  return `${work.sourceId}|${title}|${work.pubYear ?? ''}`;
}

/**
 * Stable public id used in /works/<id>/: the first 12 characters of the lowercase base32
 * SHA-256 of the work's key. Never change this function; published URLs depend on it.
 */
export function workId(work: WorkIdentity): string {
  const digest = createHash('sha256').update(workIdKey(work), 'utf8').digest();
  return base32(digest).slice(0, ID_LENGTH);
}
