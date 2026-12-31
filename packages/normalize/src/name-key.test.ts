import { describe, expect, it } from 'vitest';
import { nameKey } from './name-key.ts';

const SAME: string[][] = [
  ['Məmmədov', 'Mamedov', 'Мамедов', 'Mammadov', 'Мәммәдов', 'MƏMMƏDOV', 'Mәmmәdov'],
  ['Məmmədova', 'Mammadova', 'Мамедова'],
  ['Əliyev', 'Aliyev', 'Алиев', 'Aliev', 'Әлијев', 'ƏLİYEV', 'ALIYEV'],
  ['Hüseynov', 'Guseynov', 'Гусейнов', 'Huseynov', 'Huseinov', 'Һүсејнов'],
  ['Quliyev', 'Kuliyev', 'Кулиев', 'Guliyev', 'Гулиев'],
  ['Hacıyev', 'Gadzhiyev', 'Гаджиев', 'Hajiyev', 'Gadjiev'],
  ['Cəfərov', 'Dzhafarov', 'Джафаров', 'Jafarov'],
  ['Xəlilov', 'Khalilov', 'Халилов'],
  ['Şükürov', 'Shukurov', 'Шукуров'],
  ['Yusifov', 'Юсифов', 'Yusufov'],
  ['Əhmədov', 'Ахмедов', 'Akhmedov', 'Ahmadov'],
  ['İsmayılov', 'Исмаилов', 'Ismayilov', 'Ismailov'],
  ['İbrahimov', 'Ибрагимов', 'Ibrahimov'],
  ['Orucov', 'Оруджев', 'Orujov'],
  ['Mehdiyev', 'Мехтиев'],
  ['İshaqov', 'Исхаков'],
  ['Kazımov', 'Кязимов'],
  ['Çələbi', 'Челеби', 'Chalabi'],
  ['Tağızadə', 'Тагизаде', 'Taghizade'],
  // Pairs found in the OpenAlex sample.
  ['Məhərrəmov', 'Магеррамов'],
  ['Atakishiyev', 'Атакишиев'],
  ['Sevinc', 'Севиндж'],
  ['Ağayeva', 'Aghayeva', 'Агаева'],
  ['Bayramova', 'Байрамова'],
  ['Elşən', 'Elshen'],
];

const DIFFERENT: [string, string][] = [
  ['Həsənov', 'Hüseynov'],
  ['Əliyev', 'Əlizadə'],
  ['Quliyev', 'Qasımov'],
  ['Kərimov', 'Rəhimov'],
  ['Xəlilov', 'Cəlilov'],
  ['Cəfərov', 'Səfərov'],
  ['Məmmədov', 'Mahmudov'],
  ['Əhmədov', 'Əhədov'],
  ['İsmayılov', 'İsgəndərov'],
  ['Həsənov', 'Həsənli'],
  ['Hacıyev', 'Hacızadə'],
  ['Əsgərov', 'Əkbərov'],
  ['Vəliyev', 'Əliyev'],
  ['Qasımov', 'Kazımov'],
  ['Qasımov', 'Haşımov'],
  ['Şükürov', 'Şəkərov'],
  ['Rəhimov', 'Rəhmanov'],
  ['Cavadov', 'Cabbarov'],
  ['Qədirov', 'Xıdırov'],
  ['Həmidov', 'Hümbətov'],
  ['Yusifov', 'Yusubov'],
  ['Süleymanov', 'Salmanov'],
  ['Bağırov', 'Bəkirov'],
  ['Məmmədov', 'Məmmədova'],
];

const COMMON_SURNAMES =
  'Məmmədov Mahmudov Məmişov Musayev Mirzəyev Muradov Məlikov Əliyev Əlizadə Əhmədov Əhədov ' +
  'Əsgərov Əkbərov Əsədov Hüseynov Həsənov Həsənli Həşimov Həmidov Heydərov Hacıyev Hacızadə ' +
  'Hümbətov Quliyev Qasımov Qurbanov Qədirov Qəhrəmanov Qarayev Kərimov Kazımov Kamilov Xəlilov ' +
  'Xudiyev Cəfərov Cəlilov Cavadov Cabbarov Səfərov Süleymanov Salmanov Səmədov Sadıqov Şükürov ' +
  'Şəkərov Şahbazov Yusifov Yusubov Yaqubov Orucov Osmanov Rəhimov Rəhmanov Rəsulov Rüstəmov ' +
  'Rzayev Vəliyev Bağırov Babayev Bayramov Nəsirov Nəzərov Nağıyev Novruzov İsmayılov İsgəndərov ' +
  'İbrahimov İmanov Abbasov Abdullayev Ağayev Axundov Tağıyev Zeynalov Fətullayev Fərzəliyev ' +
  'Paşayev Pənahov Bəkirov';

describe('nameKey', () => {
  it.each(SAME.map((spellings) => [spellings[0], spellings]))(
    'gives all spellings of %s one key',
    (_name, spellings) => {
      expect([...new Set(spellings.map(nameKey))]).toHaveLength(1);
    },
  );

  it.each(DIFFERENT)('keeps %s and %s apart', (first, second) => {
    expect(nameKey(first)).not.toBe(nameKey(second));
  });

  it('gives every common surname its own key', () => {
    const surnames = COMMON_SURNAMES.split(' ');
    expect(new Set(surnames.map(nameKey)).size).toBe(surnames.length);
  });

  it('makes the masculine key a prefix of the feminine one', () => {
    for (const name of ['Məmmədov', 'Əliyev', 'Orucov', 'Ağayev']) {
      expect(nameKey(`${name}a`)).toBe(`${nameKey(name)}a`);
    }
  });

  it('handles full names, initials and patronymics', () => {
    expect(nameKey('Мамедов Э.Г.')).toBe('mamadov a g');
    expect(nameKey('Həbib Yusif oğlu Həbibi')).toBe('gabib iusif gabibi');
    expect(nameKey('Rena A. Jafarova')).toBe(nameKey('Rəna A. Cəfərova'));
    expect(nameKey('Rаmin')).toBe(nameKey('Ramin')); // The first one has a Cyrillic а.
    expect(nameKey(' . ')).toBe('');
  });
});
