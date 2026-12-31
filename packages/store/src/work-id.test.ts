import { describe, expect, it } from 'vitest';
import { workId, type WorkIdentity } from './work-id.ts';

const work: WorkIdentity = {
  doi: null,
  openalexId: null,
  sourceId: 'elmi-eser',
  title: 'İqtisadiyyat və qida',
  pubYear: 2021,
};

describe('workId', () => {
  // Expected values were computed with Python (hashlib + base64.b32encode). They must never change.
  it.each([
    ['10.36719/2663-4619/65/12-16', 'e6u4lpxpv7rw'],
    ['10.30546/abc.2024', 'dfhgyqhu5mqu'],
  ])('gives %s the fixed id %s', (doi, id) => {
    expect(workId({ ...work, doi })).toBe(id);
  });

  it.each([
    '10.30546/ABC.2024',
    'https://doi.org/10.30546/abc.2024',
    'HTTPS://DOI.ORG/10.30546/Abc.2024',
    '  10.30546/abc.2024 \n',
  ])('gives the same id for the spelling %j', (doi) => {
    expect(workId({ ...work, doi })).toBe('dfhgyqhu5mqu');
  });

  it('ignores title, source and year when there is a DOI', () => {
    const doi = '10.30546/abc.2024';
    expect(workId({ doi, openalexId: 'W1', sourceId: 'x', title: 'Y', pubYear: null })).toBe(
      'dfhgyqhu5mqu',
    );
  });

  it('uses the OpenAlex id without a DOI, whatever the title says', () => {
    const openalexId = 'W4306533428';
    expect(workId({ ...work, openalexId })).toBe('zy6aawtkye4l');
    expect(workId({ ...work, openalexId, title: 'Y', pubYear: null })).toBe('zy6aawtkye4l');
    expect(() => workId({ ...work, openalexId: 'https://openalex.org/W1' })).toThrow('OpenAlex');
  });

  it('uses source, normalized title and year without either', () => {
    expect(workId({ ...work, title: 'İQTİSADİYYAT  VƏ QIDA.' })).toBe('dbvcbkm26th2');
    expect(workId({ ...work, title: 'İqtisadiyyat və qıda' })).toBe('dbvcbkm26th2');
    expect(workId({ ...work, title: 'İqtisadiyyat və qıda', pubYear: 2022 })).not.toBe(
      'dbvcbkm26th2',
    );
  });

  it('rejects an invalid DOI and an empty title instead of guessing', () => {
    expect(() => workId({ ...work, doi: 'not-a-doi' })).toThrow('Not a valid DOI');
    expect(() => workId({ ...work, title: ' … ' })).toThrow('needs a title');
  });
});
