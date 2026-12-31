import { describe, expect, it } from 'vitest';
import { titleKey } from './title-key.ts';

describe('titleKey', () => {
  it('lowercases dotted and dotless i the Azerbaijani way', () => {
    expect(titleKey('İQTİSADİYYAT VƏ QIDA')).toBe('iqtisadiyyat və qıda');
  });

  it('ignores punctuation and repeated whitespace', () => {
    expect(titleKey('  «Azərbaycan   dili»: tarix,  müasirlik. ')).toBe(
      'azərbaycan dili tarix müasirlik',
    );
  });

  it('treats composed and decomposed letters alike', () => {
    expect(titleKey('Şəki İpəyi'.normalize('NFD'))).toBe(titleKey('Şəki İpəyi'));
  });

  it('keeps Cyrillic letters', () => {
    expect(titleKey('Азәрбајҹан Дили')).toBe('азәрбајҹан дили');
  });

  it('ignores Cyrillic letters mixed into a Latin title', () => {
    expect(titleKey('Dövlәt sektoru')).toBe(titleKey('Dövlət sektoru'));
  });
});
