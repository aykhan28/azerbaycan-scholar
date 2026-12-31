import { describe, expect, it } from 'vitest';
import { CONFIDENT, detectLanguage } from '../src/detect-language.ts';
import text from './fixtures/language-200.jsonl?raw';

/**
 * 200 harvested works, at most two per journal, labelled before the detector saw them. Rules may
 * be tuned on `tuning` only. `detector` and `confidence` record the result when it was measured.
 */
interface LabelledRecord {
  id: string;
  set: 'tuning' | 'check';
  title: string;
  otherTitles: string[];
  abstract: string;
  label: 'az' | 'not_az' | 'unsure';
  detector: string | null;
  confidence: number;
}

const records = text
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as LabelledRecord);

describe('detectLanguage on 200 labelled works', () => {
  it.each(['tuning', 'check'] as const)('tells az from not az in 95%% of the %s half', (set) => {
    const known = records.filter((record) => record.set === set && record.label !== 'unsure');
    const wrong = known.filter(
      (record) => (detectLanguage(record).language === 'az') !== (record.label === 'az'),
    );
    expect(known.length).toBeGreaterThan(85);
    expect(wrong.length / known.length).toBeLessThanOrEqual(0.05);
  });

  it('matches the results recorded in the fixture', () => {
    const changed = records.filter((record) => {
      const { language, confidence } = detectLanguage(record);
      return language !== record.detector || confidence !== record.confidence;
    });
    expect(changed.map((record) => record.id)).toEqual([]);
  });

  it('sends English works with an Azerbaijani second title to a person', () => {
    const translated = records.filter(
      (record) => record.label === 'unsure' && record.otherTitles.length > 0,
    );
    expect(translated).toHaveLength(5);
    for (const record of translated) {
      expect(detectLanguage(record).confidence).toBeLessThan(CONFIDENT);
    }
  });
});
