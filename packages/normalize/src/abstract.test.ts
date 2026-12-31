import { describe, expect, it } from 'vitest';
import { invertedIndexToText, jatsToText } from './abstract.ts';
import { rawRecords } from './fixtures.ts';

describe('jatsToText', () => {
  it.each(rawRecords.crossref.map((record) => [record.id, record.abstract]))(
    'leaves only text of the real abstract %s',
    (_id, jats) => {
      const text = jatsToText(jats);
      expect(jats).toContain('<jats:p>');
      expect(jats).toContain(text.slice(0, 40));
      expect(text).not.toMatch(/<|jats:|&\w+;/);
    },
  );

  it('separates paragraphs and drops the "Abstract" heading', () => {
    const jats =
      '<jats:title>Xülasə</jats:title><jats:sec><jats:title>Məqsəd</jats:title><jats:p>Birinci\n  <jats:italic>abzas</jats:italic>.</jats:p><jats:p>İkinci.</jats:p></jats:sec>';
    expect(jatsToText(jats)).toBe('Məqsəd\nBirinci abzas.\nİkinci.');
  });

  it('decodes entities, also when escaped twice, and keeps comparison signs', () => {
    expect(jatsToText('<p>A &amp; B, p &lt; 0,05, H<sub>2</sub>O &#x259; &#601;</p>')).toBe(
      'A & B, p < 0,05, H2O ə ə',
    );
    expect(jatsToText('x &amp;lt; y, a < b')).toBe('x < y, a < b');
    expect(jatsToText('&unknown; &#0;')).toBe('&unknown; &#0;');
  });

  it('drops TeX that repeats a formula', () => {
    const jats =
      '<jats:p>a <jats:alternatives><jats:tex-math>$x^2$</jats:tex-math><mml:math><mml:mi>x</mml:mi></mml:math></jats:alternatives> b</jats:p>';
    expect(jatsToText(jats)).toBe('a x b');
  });
});

describe('invertedIndexToText', () => {
  it('rebuilds a real abstract in word order', () => {
    const index = rawRecords.openalex.abstract_inverted_index as unknown as Record<
      string,
      number[]
    >;
    const text = invertedIndexToText(index);
    const words = Object.values(index).flat().length;
    expect(text.split(' ')).toHaveLength(words);
    const first = Object.entries(index).find(([, positions]) => positions.includes(0))?.[0];
    expect(text.startsWith(first ?? '?')).toBe(true);
  });

  it('repeats words and accepts missing abstracts', () => {
    expect(invertedIndexToText({ dil: [0, 2], və: [1] })).toBe('dil və dil');
    expect(invertedIndexToText(null)).toBe('');
  });
});
