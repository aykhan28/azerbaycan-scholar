import { describe, expect, it } from 'vitest';
import { CONFIDENT, detectLanguage, detectTextLanguage } from './detect-language.ts';
import { labelledWorks } from './fixtures.ts';

const known = labelledWorks.filter((work) => work.language !== 'unclear');

describe('detectLanguage on real works', () => {
  it.each(['development', 'check'] as const)('is right on at least 95%% of the %s set', (set) => {
    const works = known.filter((work) => work.set === set);
    const wrong = works.filter((work) => {
      const expected = work.language === 'other' ? null : work.language;
      return detectLanguage(work).language !== expected;
    });
    expect(wrong.length / works.length).toBeLessThanOrEqual(0.05);
  });

  it('is never confident and wrong about Azerbaijani', () => {
    const wrong = known.filter((work) => {
      const guess = detectLanguage(work);
      return (
        guess.confidence >= CONFIDENT && (guess.language === 'az') !== (work.language === 'az')
      );
    });
    expect(wrong.map((work) => work.title)).toEqual([]);
  });

  it('leaves works it cannot place to a person', () => {
    const unclear = labelledWorks.filter((work) => work.language === 'unclear');
    expect(unclear.length).toBeGreaterThan(5);
    for (const work of unclear) expect(detectLanguage(work).confidence).toBeLessThan(CONFIDENT);
  });
});

describe('detectLanguage', () => {
  it.each([
    // Book titles in the 1958–1991 alphabet; the APIs returned no works written in it.
    ['Азәрбајҹан Совет Енсиклопедијасы', 'az'],
    ['Азәрбајҹан дилинин изаһлы лүғәти', 'az'],
    ['Азәрбајҹан әдәбијјаты тарихи', 'az'],
    ['История азербайджанской литературы', 'ru'],
    ['Kompüter şəbəkələri', 'az'],
    ['Dövlәt sektoru müәssisәlәri', 'az'],
    ['Türk dili üzerine bir araştırma', 'tr'],
    ['A history of the Azerbaijani language', 'en'],
  ])('detects %s as %s from the title alone', (title, language) => {
    const guess = detectLanguage({ title, abstract: null });
    expect(guess.language).toBe(language);
    expect(guess.confidence).toBeGreaterThanOrEqual(CONFIDENT);
  });

  it('takes the title over a translated abstract', () => {
    const abstract = 'The article deals with the history of the literary language.';
    const guess = detectLanguage({ title: 'Ədəbi dilin tarixi', abstract });
    expect(guess.language).toBe('az');
    expect(guess.confidence).toBeGreaterThanOrEqual(CONFIDENT);
    expect(guess.reasons.at(-1)).toBe('az title with a translated en abstract');
  });

  it('is unsure about a Russian title with an Azerbaijani abstract', () => {
    const guess = detectLanguage({
      title: 'Особенности развития литературного языка',
      abstract: 'Məqalədə ədəbi dilin inkişaf xüsusiyyətləri araşdırılır.',
    });
    expect(guess).toMatchObject({ language: 'ru', confidence: 0.5 });
  });

  it.each([null, '', '12345', 'فضائل الشهور'])('knows nothing about %j', (title) => {
    expect(detectLanguage({ title, abstract: null })).toMatchObject({
      language: null,
      confidence: 0,
    });
  });

  // Based on harvested titles. All were taken for Azerbaijani or left to a person before.
  it.each([
    ['Uzbek', 'MAKTABGACHA TARBIYA YOSHIDAGI BOLALARNI SAVODGA TAYYORLASH VA RIVOJLANTIRISH'],
    ['Uzbek', 'BIZNES BOSHQARUVIDA LIDERLIK QOBILIYATI VA SAMARALI QAROR QABUL QILISH'],
    ['Karakalpak', 'KÚNXOJA SHIǴARMALARINIŃ KÓRKEMLIK ÓZGESHELIGI HÁM ÁDEBIYATÍŃ ORNÍ'],
    ['Kyrgyz', 'САНАРИПТИК БИЛИМ БЕРҮҮДӨ ОКУТУУ МЕТОДДОРУ ЖАНА АЛАРДЫН НАТЫЙЖАЛУУЛУГУ'],
    ['Ukrainian', 'АКТУАЛЬНІ ПИТАННЯ ПРАВОВОЇ ОХОРОНИ РОСЛИННОГО СВІТУ'],
    ['Kazakh', 'Қазақ әдебиетінің тарихы және өнері'],
  ])('is sure that a %s title is in another language', (_language, title) => {
    const guess = detectLanguage({ title, abstract: null });
    expect(guess.language).toBeNull();
    expect(guess.confidence).toBeGreaterThanOrEqual(CONFIDENT);
  });

  it('leaves a foreign title with an Azerbaijani abstract to a person', () => {
    const guess = detectLanguage({
      title: 'АКТУАЛЬНІ ПИТАННЯ ПРАВОВОЇ ОХОРОНИ',
      abstract: 'Məqalədə hüquqi mühafizə məsələləri araşdırılır.',
    });
    expect(guess.confidence).toBeLessThan(CONFIDENT);
  });

  it.each([
    'Our blood memory 31 march',
    'Body language',
    'Nizami Ganjavi’s "Khamsa" and its heroes',
    'Budaq Munshi Qazvini, author of “Javahir al-Akhbar"',
  ])('leaves the short English title %j with an az abstract to a person', (title) => {
    const abstract = 'Hər bir xalqın tarixində faciələr olub və məqalədə onlar araşdırılır.';
    const guess = detectLanguage({ title, abstract });
    expect(guess.confidence).toBeLessThan(CONFIDENT);
    expect(guess.reasons.at(-1)).toBe('en title with an az abstract');
  });

  it.each(['Yuxunun fizioloji mexanizmi', 'Diferensial operatorlar', 'Microsoft Word redaktoru'])(
    'still accepts the az title %j without az letters',
    (title) => {
      const abstract = 'Hər bir xalqın tarixində faciələr olub və məqalədə onlar araşdırılır.';
      expect(detectLanguage({ title, abstract })).toMatchObject({ language: 'az' });
      expect(detectLanguage({ title, abstract }).confidence).toBeGreaterThanOrEqual(CONFIDENT);
    },
  );

  it.each([
    'KÚNXOJA SHIǴARMALARINIŃ KÓRKEMLIK ÓZGESHELIGI',
    'La Contradiction Inter-Qizilbache et Defaite de Tchaldiran (920/1514)',
    'СРАВНЕНИЕ МЕЖДУ СОБОЙ SQLSERVER, SQL LITE, MYSQL',
    'MAXQDA eğitimi verildi',
    'Yalnız ebeveynler maratonu tek başına koşuyor!',
    'Nasimi\'s "Anal-haqq" philosophy',
  ])('does not take %j for Azerbaijani', (title) => {
    const { language, confidence } = detectLanguage({ title, abstract: null });
    expect(language === 'az' && confidence >= CONFIDENT).toBe(false);
  });

  it.each(['SİVİLİZASİYALARIN TOQQUŞMASI', 'QLOBAL İQTİSADİYYATDA TURİZM'])(
    'still accepts the az title %j without ə',
    (title) => {
      const guess = detectLanguage({ title, abstract: null });
      expect(guess.language).toBe('az');
      expect(guess.confidence).toBeGreaterThanOrEqual(CONFIDENT);
    },
  );

  it('goes by the title when the abstract has a broken font encoding', () => {
    const abstract = String.raw`$]ԥUED\FDQGD \HJDQԥ ]ԥGԥVL UHNRQVWUXNWLY FԥUUDKL\\ԥVL ú|EԥVL DNDGHPLN 2IWDOPRORJL\D 0ԥUNԥ]LQLQ Qԥ]GLQGԥ \DUDGÕODUDT IԥDOL\\ԥW ÕQÕQ`;
    const guess = detectLanguage({ title: 'GÖZÜN ZƏDƏSİ VƏ CƏRRAHİYYƏSİ ŞÖBƏSİ', abstract });
    expect(guess.language).toBe('az');
    expect(guess.confidence).toBeGreaterThanOrEqual(CONFIDENT);
  });

  it('decides works with English metadata only, but not those with an Azerbaijani title', () => {
    const work = { title: 'Waqfs and poverty alleviation in Azerbaijan', abstract: null };
    expect(detectLanguage(work)).toMatchObject({ language: 'en', confidence: CONFIDENT });
    const otherTitles = ['Azərbaycanda vəqflər və yoxsulluğun azaldılması'];
    expect(detectLanguage({ ...work, otherTitles }).confidence).toBeLessThan(CONFIDENT);
  });

  it('is not sure about a long text without ə', () => {
    const text = 'Qafqaz albaniyasinin tarixi cografiyasinin tarixsunasligi haqqinda qisa qeydler';
    expect(detectTextLanguage(text).confidence).toBeLessThan(CONFIDENT);
  });
});
