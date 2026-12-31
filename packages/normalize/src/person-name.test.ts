import { describe, expect, it } from 'vitest';
import { splitPersonName } from './person-name.ts';

describe('splitPersonName', () => {
  it.each([
    ['Rəşad Əliyev', 'Rəşad', 'Əliyev'],
    ['Əliyev Rəşad', 'Rəşad', 'Əliyev'],
    ['Aynur Oktay qızı Səfərzadə', 'Aynur Oktay qızı', 'Səfərzadə'],
    ['R.M. Bağırova', 'R.M.', 'Bağırova'],
    ['R.M.Bağırova', 'R.M.', 'Bağırova'],
    ['Bədəlova A.N.', 'A.N.', 'Bədəlova'],
    ['Z. Sərdar', 'Z.', 'Sərdar'],
    ['Дж.П. Исаев', 'Дж.П.', 'Исаев'],
    ['Abdullayeva, G.B.', 'G.B.', 'Abdullayeva'],
    ['İBRAHİM İBRAHİMLİ', 'İBRAHİM', 'İBRAHİMLİ'],
    ['Əli Quliyev', 'Əli', 'Quliyev'],
  ])('splits %j', (name, given, family) => {
    expect(splitPersonName(name)).toEqual({ given, family });
  });

  it.each(['Kazım Musa', 'Aygün', 'Əliyev Quliyev', 'Mirzə Fətəli Axundov, A., B.'])(
    'does not guess for %j',
    (name) => {
      expect(splitPersonName(name)).toBeNull();
    },
  );
});
