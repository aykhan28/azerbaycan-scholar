import { describe, expect, it } from 'vitest';
import {
  azCyrillicToLatin,
  azLatinToCyrillic,
  cyrillicToLatin,
  russianToLatin,
} from './transliterate.ts';

const PAIRS = [
  ['Азәрбајҹан Совет Енсиклопедијасы', 'Azərbaycan Sovet Ensiklopediyası'],
  ['Мәммәдгулузадә Ҹәлил', 'Məmmədquluzadə Cəlil'],
  ['Һүсејн Ҹавид', 'Hüseyn Cavid'],
  ['ҝөзәл чичәк, ағ шәһәр', 'gözəl çiçək, ağ şəhər'],
  ['ИЛҺАМ ГЫЗЫ', 'İLHAM QIZI'],
] as const;

describe('Azerbaijani Cyrillic', () => {
  it.each(PAIRS)('%s ↔ %s', (cyrillic, latin) => {
    expect(azCyrillicToLatin(cyrillic)).toBe(latin);
    expect(azLatinToCyrillic(latin)).toBe(cyrillic);
  });
});

describe('Russian', () => {
  it.each([
    ['Мамедов', 'Mamedov'],
    ['Гаджиев', 'Gadzhiev'],
    ['Ханларова Н.А.', 'Khanlarova N.A.'],
    ['ЮСИФОВ', 'YUSIFOV'],
    ['Гюльнара', 'Gyulnara'],
  ])('writes %s as %s', (russian, latin) => {
    expect(russianToLatin(russian)).toBe(latin);
  });
});

describe('cyrillicToLatin', () => {
  it('chooses the table for each word', () => {
    expect(cyrillicToLatin('Әлијев, Гусейнов, Smith')).toBe('Əliyev, Guseynov, Smith');
  });
});
