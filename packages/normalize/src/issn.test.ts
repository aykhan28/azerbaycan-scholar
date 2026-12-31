import { describe, expect, it } from 'vitest';
import { isValidIssn } from './issn.ts';

describe('isValidIssn', () => {
  it.each(['2663-4619', '2224-9257', '3006-1342', '2788-516X', '2708-986X'])(
    'accepts %s',
    (issn) => {
      expect(isValidIssn(issn)).toBe(true);
    },
  );

  it.each(['2663-4618', '2788-5160', '2663-461X'])(
    'rejects the wrong check digit in %s',
    (issn) => {
      expect(isValidIssn(issn)).toBe(false);
    },
  );

  it.each(['', '26634619', '2663 4619', '2788-516x', '2663-46190', 'ISSN 2663-4619'])(
    'rejects the format of %j',
    (issn) => {
      expect(isValidIssn(issn)).toBe(false);
    },
  );
});
