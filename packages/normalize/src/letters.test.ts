import { describe, expect, it } from 'vitest';
import { azLowerCase, fixMixedScript, toAscii } from './letters.ts';

describe('azLowerCase', () => {
  it.each([
    ['İLHAM', 'ilham'],
    ['QIZI', 'qızı'],
    ['ƏLİYEVA ŞÖLƏ', 'əliyeva şölə'],
    ['I\u0307lham', 'ilham'],
    ['МӘММӘДОВ ҸАВАД', 'мәммәдов ҹавад'],
  ])('lowercases %s', (text, expected) => {
    expect(azLowerCase(text)).toBe(expected);
  });
});

describe('fixMixedScript', () => {
  it.each([
    // Real titles with Cyrillic ә or а inside Latin words.
    ['Qida sәnayesi müәssisәlәrindә', 'Qida sənayesi müəssisələrində'],
    ['ŞӘRABÇILIQ SӘNAYESİNİN İNKİŞAFI VӘ', 'ŞƏRABÇILIQ SƏNAYESİNİN İNKİŞAFI VƏ'],
    ['NEFT EMАLI SƏNАYESINDƏ', 'NEFT EMALI SƏNAYESINDƏ'],
    ['Мaмедов', 'Мамедов'],
  ])('repairs %s', (text, expected) => {
    expect(fixMixedScript(text)).toBe(expected);
  });

  it('leaves words of one script alone', () => {
    const text = 'Азәрбајҹан вә Azərbaycan, Россия';
    expect(fixMixedScript(text)).toBe(text);
  });
});

describe('toAscii', () => {
  it('writes ə as a or e and drops diacritics', () => {
    expect(toAscii('Məmmədov', 'a')).toBe('mammadov');
    expect(toAscii('Azərbaycan şəhərləri', 'e')).toBe('azerbaycan seherleri');
    expect(toAscii('ÇIRAQ İşığı', 'a')).toBe('ciraq isigi');
  });

  it('keeps Cyrillic letters whole', () => {
    expect(toAscii('Байрамов', 'a')).toBe('байрамов');
  });
});
