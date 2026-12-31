import { describe, expect, it } from 'vitest';
import { CONFIDENT, detectLanguage } from '../src/detect-language.ts';
import text from './fixtures/language-200.jsonl?raw';

/**
 * 200 harvested works, at most two per journal, labelled before the detector saw them; the
 * maintainer decided the unclear ones by opening the articles. Rules may be tuned on `tuning`
 * only. `detector` and `confidence` record the result when it was measured.
 */
interface LabelledRecord {
  id: string;
  set: 'tuning' | 'check';
  title: string;
  otherTitles: string[];
  abstract: string;
  label: 'az' | 'not_az';
  detector: string | null;
  confidence: number;
}

const records = text
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as LabelledRecord);

const isWrong = (record: LabelledRecord) =>
  (detectLanguage(record).language === 'az') !== (record.label === 'az');
const isDecided = (record: LabelledRecord) => detectLanguage(record).confidence >= CONFIDENT;

describe('detectLanguage on 200 labelled works', () => {
  it.each(['tuning', 'check'] as const)(
    'is right on 95%% of the works it decides alone, %s half',
    (set) => {
      const decided = records.filter((record) => record.set === set && isDecided(record));
      expect(decided.length).toBeGreaterThan(85);
      expect(decided.filter(isWrong).length / decided.length).toBeLessThanOrEqual(0.05);
    },
  );

  it('misses Azerbaijani works only when their metadata is English', () => {
    // A known limit, accepted for the first release: nothing in these records is Azerbaijani.
    const missed = records.filter(
      (record) => record.label === 'az' && isDecided(record) && isWrong(record),
    );
    expect(missed).toHaveLength(7);
    for (const record of missed) expect(detectLanguage(record).language).toBe('en');
  });

  it('matches the results recorded in the fixture', () => {
    const changed = records.filter((record) => {
      const { language, confidence } = detectLanguage(record);
      return language !== record.detector || confidence !== record.confidence;
    });
    expect(changed.map((record) => record.id)).toEqual([]);
  });
});
