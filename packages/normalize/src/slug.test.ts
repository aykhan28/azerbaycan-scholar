import { describe, expect, it } from 'vitest';
import { slugify } from './slug.ts';

describe('slugify', () => {
  it.each([
    ['Elmi əsərlər', 'elmi-eserler'],
    ['ƏIİŞÇĞÖÜ əıişçğöü', 'eiiscgou-eiiscgou'],
    ['İQTİSADİYYAT VƏ QIDA', 'iqtisadiyyat-ve-qida'],
    ['Xəbərlər məcmuəsi.', 'xeberler-mecmuesi'],
    ['Advances in Biology & Earth Sciences', 'advances-in-biology-earth-sciences'],
    ['  «Dil»  və   ədəbiyyat (Bakı) ', 'dil-ve-edebiyyat-baki'],
    ['Ekoènergetika', 'ekoenergetika'],
    ['Вестник науки', 'vestnik-nauki'],
    ['Биомедицина (Баку)', 'biomeditsina-baku'],
    ['Азәрбајҹан', 'azerbaycan'],
  ])('turns %j into %s', (text, slug) => {
    expect(slugify(text)).toBe(slug);
  });

  it('gives the same slug for decomposed letters', () => {
    expect(slugify('Şəki çörəyi й'.normalize('NFD'))).toBe(slugify('Şəki çörəyi й'));
  });
});
