import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SourceInput, Store } from '@azerbaycan-scholar/store';
import { openTestStore } from '@azerbaycan-scholar/store/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { splitAuthors, splitNames, withoutOrganizations } from './authors.ts';
import { chooseAbstracts, chooseTitles, hideEmails, mergeAuthors } from './build-work.ts';
import { decideWorks, type Decisions } from './decide-works.ts';
import { toLandingRecord } from './landing-records.ts';
import { parseLanguageDecisions } from './language-decisions.ts';
import { appendLanguageDecision, reviewWorks, selectForReview } from './language-review-command.ts';
import { normalizeWorks } from './normalize-command.ts';
import { parseSuppressions } from './suppressions.ts';
import { doiUrl } from './work-metadata.ts';

const source = (id: string): SourceInput => ({
  id,
  type: 'journal',
  nameOriginal: id,
  nameLatin: null,
  publisher: null,
  country: 'AZ',
  issns: [],
  doiPrefix: null,
  openalexSourceId: null,
  homepageUrl: null,
  platform: 'unknown',
  oaiEndpoint: null,
  aakRecognized: false,
  aakFields: [],
  harvestMethod: 'openalex_crossref',
  active: true,
  notes: null,
});

const TITLE = 'Azərbaycan ədəbiyyatında milli kimlik məsələsi';
const ABSTRACT =
  'Məqalədə ədəbi dilin inkişaf xüsusiyyətləri araşdırılır və nəticələr təqdim olunur.';
const ENGLISH = 'The article discusses the development of the literary language and its results.';

let store: Store;
let decisions: Decisions;

beforeEach(async () => {
  store = openTestStore();
  await store.upsertSource(source('a'));
  await store.upsertSource(source('b'));
  decisions = { languages: new Map(), sites: new Map([['good.example', 'trusted']]) };
});
afterEach(() => store.close());

const crossref = (DOI: string, fields: object = {}, sourceId = 'a') =>
  store.saveHarvestRecords([
    {
      sourceApi: 'crossref',
      externalId: DOI,
      sourceId,
      payload: {
        DOI,
        type: 'journal-article',
        title: [TITLE],
        author: [{ given: 'Rəşad', family: 'Əliyev' }],
        issued: { 'date-parts': [[2024, 5]] },
        created: { 'date-time': '2024-06-01T00:00:00Z' },
        ...fields,
      },
    },
  ]);

const openalex = (id: string, doi: string | null, fields: object = {}, sourceId = 'a') =>
  store.saveHarvestRecords([
    {
      sourceApi: 'openalex',
      externalId: id,
      sourceId,
      payload: {
        id: `https://openalex.org/${id}`,
        doi: doi && `https://doi.org/${doi}`,
        title: TITLE,
        type: 'article',
        publication_year: 2024,
        authorships: [{ raw_author_name: 'Əliyev Rəşad', author: { display_name: 'R. Aliyev' } }],
        ...fields,
      },
    },
  ]);

const landing = (key: string, language: string, title: string) =>
  store.saveHarvestRecords([
    {
      sourceApi: 'landing',
      externalId: key,
      sourceId: 'a',
      payload: toLandingRecord('https://good.example/1', {
        status: 'page',
        url: 'https://good.example/1',
        html: `<meta name="citation_language" content="${language}"><meta name="citation_title" content="${title}">`,
      }),
    },
  ]);

const run = (suppressions = new Map<string, string>()) =>
  normalizeWorks(store, decisions, suppressions);
const works = () => store.listWorks({ includeHidden: true });

describe('normalizeWorks', () => {
  it('joins OpenAlex and Crossref by DOI and changes nothing when run again', async () => {
    await openalex('W1', '10.1234/ABC', {
      abstract_inverted_index: { [ENGLISH]: [0] },
      primary_location: { landing_page_url: 'https://journal.example/view/1' },
    });
    await crossref('10.1234/abc', {
      abstract: `<jats:p>${ABSTRACT} Əlaqə: ad.soyad@mail.example.az</jats:p>`,
      resource: { primary: { URL: 'https://journal.example/files/1.pdf' } },
      'published-online': { 'date-parts': [[2024, 5]] },
      'published-print': { 'date-parts': [[2024, 5, 7]] },
      assertion: [{ name: 'received', value: '2024-01-15' }],
      author: [
        { given: 'Rəşad', family: 'Əliyev', ORCID: 'https://orcid.org/0000-0002-1825-0097' },
      ],
    });
    expect((await run()).changes).toMatchObject({ inserted: 1 });
    const [work] = await works();
    expect(work).toMatchObject({
      doi: '10.1234/abc',
      openalexId: 'W1',
      title: TITLE,
      abstract: `${ABSTRACT} Əlaqə: [e-poçt gizlədildi]`,
      abstractAlt: [{ lang: 'en', text: ENGLISH }],
      abstractSource: 'crossref',
      dateReceived: '2024-01-15',
      dateAccepted: null,
      datePublishedOnline: '2024-05',
      datePublishedPrint: '2024-05-07',
      landingUrl: 'https://journal.example/view/1',
      languageSource: 'detector',
    });
    expect(work?.authors).toEqual([
      {
        name: 'Əliyev Rəşad',
        nameRaw: 'Əliyev Rəşad',
        nameSplit: false,
        given: 'Rəşad',
        family: 'Əliyev',
        nameLatin: 'Əliyev Rəşad',
        orcid: '0000-0002-1825-0097',
        affiliationRaw: null,
      },
    ]);
    expect((await run()).changes).toEqual({ inserted: 0, updated: 0, unchanged: 1, deleted: 0 });
    expect(await works()).toEqual([work]);
  });

  it('keeps only Azerbaijani articles and sends unclear ones to review', async () => {
    await crossref('10.1234/az');
    await crossref('10.1234/en', { title: ['The history of the literary language'] });
    await crossref('10.1234/unsure', { title: ['History of the language'], abstract: ABSTRACT });
    await crossref('10.1234/issue', { type: 'journal-issue' });
    await crossref('10.1234/untitled', { title: [] });
    const { sources } = await run();
    expect(sources).toEqual([{ id: 'a', name: 'a', az: 1, not_az: 1, review: 1, not_article: 2 }]);
    expect((await works()).map(({ doi }) => doi)).toEqual(['10.1234/az']);
    expect(await store.listLanguageReviews()).toMatchObject([
      { harvestRecordId: 'crossref:10.1234/unsure', decision: null },
    ]);

    decisions.languages.set('10.1234/unsure', 'az');
    decisions.languages.set('10.1234/az', 'not_az');
    expect((await run()).changes).toMatchObject({ inserted: 1, deleted: 1 });
    expect(await works()).toMatchObject([
      { doi: '10.1234/unsure', languageSource: 'manual', languageConfidence: null },
    ]);
    expect(await store.listLanguageReviews()).toEqual([]);
  });

  it('believes a trusted page before the detector and takes the Azerbaijani title from it', async () => {
    const russian = 'Особенности развития литературного языка в современный период';
    await crossref('10.1234/ru', { title: [russian] });
    await landing('10.1234/ru', 'az', TITLE);
    await crossref('10.1234/az');
    await landing('10.1234/az', 'ru', TITLE);
    await run();
    expect(await works()).toMatchObject([
      {
        doi: '10.1234/ru',
        title: TITLE,
        titleAlt: [{ lang: 'ru', text: russian }],
        languageSource: 'landing',
      },
    ]);
  });

  it('joins an article registered under several DOIs and keeps the others', async () => {
    await openalex('W1', '10.5281/zenodo.5');
    await openalex('W2', '10.1234/only-openalex');
    await crossref('10.1234/late', { created: { 'date-time': '2025-01-01T00:00:00Z' } });
    await crossref('10.1234/early', { abstract: null });
    await openalex('W3', null, { title: `“${TITLE}”.` });
    const { merged } = await run();
    expect(merged).toHaveLength(1);
    expect(await works()).toMatchObject([
      {
        doi: '10.1234/early',
        doiAlt: ['10.1234/late', '10.1234/only-openalex', '10.5281/zenodo.5'],
      },
    ]);
  });

  it('keeps an article apart that appeared in another volume, issue or page', async () => {
    await crossref('10.1234/1', { volume: '5', issue: '01', page: '10-15' });
    await crossref('10.1234/2', { volume: '5', issue: '1', page: '10–16' });
    await crossref('10.1234/3');
    await crossref('10.1234/4', { volume: '6', issue: '1', page: '10-15' });
    await crossref('10.1234/5', { volume: '5', issue: '2', page: '10-15' });
    await crossref('10.1234/6', { volume: '5', issue: '1', page: '20-25' });
    await run();
    const found = (await works()).map(({ doi, doiAlt }) => [doi, ...doiAlt].join(' '));
    expect(found.sort()).toEqual([
      '10.1234/1 10.1234/2 10.1234/3',
      '10.1234/4',
      '10.1234/5',
      '10.1234/6',
    ]);
  });

  it('leaves az works of one publisher with an English original title to a person', async () => {
    const fields = { 'original-title': ['The history of the literary language'] };
    await crossref('10.36719/a', fields);
    await crossref('10.36719/b', { title: ['Azərbaycan dilinin tarixi məsələləri'] });
    await crossref('10.1234/a', { ...fields, title: ['Ədəbi dilin üslub məsələləri'] });
    await run();
    expect((await works()).map(({ doi }) => doi).sort()).toEqual(['10.1234/a', '10.36719/b']);
    expect(await store.listLanguageReviews()).toMatchObject([
      { harvestRecordId: 'crossref:10.36719/a', guess: 'az', decision: null },
    ]);
    const { articles } = await decideWorks(store, decisions);
    expect(selectForReview(articles, 'original-title-en')).toHaveLength(1);
    decisions.languages.set('10.36719/a', 'az');
    await run();
    expect(await works()).toHaveLength(3);
  });

  it('shows no placeholder pages', async () => {
    await crossref('10.28942/a', { page: '1-3' });
    await run();
    expect((await works())[0]?.pages).toBeNull();
  });

  it('ignores the placeholder pages 1-3 of one publisher within an issue', async () => {
    await crossref('10.28942/a', { volume: '3', issue: '2', page: '1-3' });
    await crossref('10.28942/b', { volume: '3', issue: '2', page: '120-123' });
    await crossref('10.28942/c', { volume: '4', issue: '2', page: '1-3' });
    await crossref('10.1234/a', { volume: '7', issue: '2', page: '1-3' });
    await crossref('10.1234/b', { volume: '7', issue: '2', page: '120-123' });
    await run();
    const found = (await works()).map(({ doi, doiAlt }) => [doi, ...doiAlt].join(' '));
    expect(found.sort()).toEqual(['10.1234/a', '10.1234/b', '10.28942/b 10.28942/a', '10.28942/c']);
  });

  it('prefers the DOI of the article to one that names the whole issue', async () => {
    await crossref('10.1234/x.2024.1', { created: { 'date-time': '2020-01-01T00:00:00Z' } });
    await crossref('10.1234/x.2024.1.005');
    await run();
    expect(await works()).toMatchObject([
      { doi: '10.1234/x.2024.1.005', doiAlt: ['10.1234/x.2024.1'] },
    ]);
  });

  it('keeps works apart that differ in year, author or journal, or have no author', async () => {
    await crossref('10.1234/1');
    await crossref('10.1234/2', { issued: { 'date-parts': [[2023]] } });
    await crossref('10.1234/3', { author: [{ family: 'Quliyev' }] });
    await crossref('10.1234/4', {}, 'b');
    await crossref('10.1234/5', { author: [] });
    await crossref('10.1234/6', { author: [] });
    const { merged, markdown } = await run();
    expect(merged).toEqual([]);
    expect(await works()).toHaveLength(6);
    expect(markdown).toContain('Same article in several journals, kept apart | 1 |');
  });

  it('links to the DOI as registered, and hides a work that only has a file', async () => {
    await crossref('10.1234/a.', { resource: { primary: { URL: 'https://j.example/a.pdf' } } });
    await openalex('W9', null, {
      title: `${TITLE} II`,
      primary_location: { landing_page_url: 'https://j.example/b.pdf' },
    });
    await run();
    const found = new Map((await works()).map((work) => [work.doi, work.landingUrl]));
    expect(found).toEqual(
      new Map([
        ['10.1234/a', 'https://doi.org/10.1234/a.'],
        [null, null],
      ]),
    );
    expect(await store.countWorks()).toBe(1);
  });

  it('applies and lifts suppressions by any DOI or by id', async () => {
    await crossref('10.1234/1');
    await openalex('W1', '10.5281/zenodo.5');
    await run(new Map([['10.5281/zenodo.5', 'author asked']]));
    const [work] = await works();
    expect(work).toMatchObject({ suppressed: true, suppressedReason: 'author asked' });
    expect(await store.countWorks()).toBe(0);
    await run(new Map([[work?.id ?? '', 'author asked']]));
    expect(await store.countWorks()).toBe(0);
    await run();
    expect(await store.countWorks()).toBe(1);
  });

  it('refuses contradicting decisions for one article and an empty store', async () => {
    await expect(run()).rejects.toThrow('No harvested works');
    await crossref('10.1234/1');
    await crossref('10.1234/2');
    decisions.languages.set('10.1234/1', 'az').set('10.1234/2', 'not_az');
    await expect(run()).rejects.toThrow('differ for one article');
  });
});

describe('work fields', () => {
  const person = (name: string) => ({
    name,
    raw: name,
    split: false,
    given: null,
    family: null,
    orcid: '0000-0002-1825-0097',
    affiliation: null,
  });

  it.each([
    ['Lalə Əfəndiyeva, Səyyarə Əliyeva; Aysel Musayeva', 3],
    ['Bədəlova A.N., Babaşlı B.H.', 2],
    ['E.U.İsakov, N.C.Hüseynova', 2],
    ['C.İ. Məmmədova, P.İ. Paşayeva C.İ. Məmmədova, P.İ. Paşayeva', 2],
    ['Aynur Əliyeva və Rəşad Quliyev', 2],
    ['Иван Петров и Анна Иванова', 2],
    ['Əliyev Anar Vidadi oğlu, Quliyeva Lalə', 2],
  ])('separates the people in %j', (text, count) => {
    expect(splitNames(text)).toHaveLength(count);
  });

  it.each([
    'Abdullayeva, G.B.',
    'Huseynova, Aynura',
    'Məmmədov, Cahangir Əbdüləli Oğlu',
    'Aynur Şərifova,',
    'Hajiyeva F.R., F.R.',
    'K.S. Abdullayeva, İ.H. Mövlayev Ş.Z. Göyüşov',
    'AMEA Fəlsəfə və Sosiologiya İnstitutu',
    'Bakı filialı, texniki və texnoloji bölmə',
    'Nizami Zeynalov, Ülviyyə Məmmədova Cəmilə Quliyeva, Aytac Rəcəbli',
  ])('does not separate %j', (text) => {
    expect(splitNames(text)).toBeNull();
  });

  it('drops the people OpenAlex invents where a repeated list was cut', () => {
    const names = (list: string[]) => splitAuthors(list.map(person)).map(({ name }) => name);
    expect(
      names(['Şəhla Yusifzadə', 'Səbinə Mahmudova Şəhla Yusifzadə', 'Səbinə Mahmudova']),
    ).toEqual(['Şəhla Yusifzadə', 'Səbinə Mahmudova']);
    expect(
      names(['A Quliyev', 'B Əliyev', 'C Həsənov A Quliyev', 'B Əliyev', 'C Həsənov']),
    ).toEqual(['A Quliyev', 'B Əliyev', 'C Həsənov']);
    expect(names(['Rəsul Qəniyev Rəsul Qəniyev'])).toEqual(['Rəsul Qəniyev']);
  });

  it('leaves out places and posts among the authors', () => {
    const list = ['Baku, Azerbaijan', 'Tourism Collage teacher', 'Ulker Yagub Aliyeva'].map(person);
    expect(withoutOrganizations(list).map(({ name }) => name)).toEqual(['Ulker Yagub Aliyeva']);
  });

  it('takes the longer author list, but Crossref when OpenAlex has other people', () => {
    const names = (a: string[], b: string[]) =>
      mergeAuthors(a.map(person), b.map(person)).map(({ name }) => name);
    expect(names(['Əli Həsənov'], ['Əli Həsənov', 'Lalə Quliyeva'])).toHaveLength(2);
    expect(names(['Əli Həsənov', 'Lalə Quliyeva'], ['Əli Həsənov'])).toHaveLength(2);
    expect(names(['Anderson Dias', 'Breno Barrioni'], ['İsaxan İsaxanlı'])).toEqual([
      'İsaxan İsaxanlı',
    ]);
  });

  it('keeps the original text, drops repeated people and an ORCID of unknown owner', () => {
    const joined = 'Rəhimov Şəfahət Rəhim, Məmmədova Gülnarə Abdulla Rəhimov Şəfahət Rəhim';
    const authors = splitAuthors([person(joined), person('Məmmədova Gülnarə Abdulla')]);
    expect(authors).toMatchObject([
      { name: 'Rəhimov Şəfahət Rəhim', raw: joined, split: true, orcid: null },
      { name: 'Məmmədova Gülnarə Abdulla', raw: joined, split: true, orcid: null },
    ]);
    expect(splitAuthors([person('Aynur Şərifova,')])).toMatchObject([
      { name: 'Aynur Şərifova', raw: 'Aynur Şərifova,', split: false },
    ]);
  });

  it('puts the Azerbaijani title first and leaves out other Azerbaijani ones', () => {
    const english = 'The question of national identity in the literature of Azerbaijan';
    expect(chooseTitles([english, TITLE, 'Qərbi Kaspi Universiteti, Məqalə müəllifi'])).toEqual({
      title: TITLE,
      titleAlt: [{ lang: 'en', text: english }],
    });
    expect(chooseTitles([english])).toEqual({ title: english, titleAlt: [] });
  });

  it('uses the title of an Azerbaijani page even when it is too short to recognize', () => {
    const russian = 'ФИБРОЛАМЕЛЛЯРНАЯ ГЕПАТОЦЕЛЛЮЛЯРНАЯ КАРЦИНОМА';
    const original = 'FİBROLAMELYAR HEPATOSELLULYAR KARSİNOMA';
    expect(chooseTitles([russian, original], original).title).toBe(original);
    expect(chooseTitles([russian, original]).title).toBe(russian);
  });

  it('hides e-mail addresses only', () => {
    expect(hideEmails('Yazın: ə.quliyev@bsu.edu.az, pass@k 5')).toBe(
      'Yazın: [e-poçt gizlədildi], pass@k 5',
    );
  });

  it('adds authors only Crossref has, but not another spelling of a known one', () => {
    const names = (list: ReturnType<typeof mergeAuthors>) => list.map(({ name }) => name);
    expect(names(mergeAuthors([person('A. Əliyev')], [person('Aydın Əliyev')]))).toEqual([
      'A. Əliyev',
    ]);
    expect(
      names(
        mergeAuthors([person('Aydın Əliyev')], [person('Vaqif Quliyev'), person('Əliyev Aydın')]),
      ),
    ).toEqual(['Aydın Əliyev', 'Vaqif Quliyev']);
    expect(mergeAuthors([], [person('Алиев Рашад')])[0]?.nameLatin).toMatch(/^\p{Script=Latin}/u);
  });

  it('leaves out organizations among the authors', () => {
    const authors = (...names: string[]) =>
      withoutOrganizations(names.map(person)).map(({ name }) => name);
    expect(authors('AEM ( Azerbaijan Science Center )', 'Mahirə Quliyeva')).toEqual([
      'Mahirə Quliyeva',
    ]);
    expect(authors('Günay Əliyeva', 'Bakı Dövlət Universiteti')).toEqual(['Günay Əliyeva']);
    expect(authors('AZERBAIJAN SCIENCE CENTER')).toEqual([]);
    expect(authors('AMEA Folklor İnstitutu')).toEqual(['AMEA Folklor İnstitutu']);
  });

  it('escapes a DOI for its link', () => {
    expect(doiUrl('10.1234/a(1)#2?x')).toBe('https://doi.org/10.1234/a(1)%232%3Fx');
  });

  it('reads suppressions and rejects one without a reason', () => {
    const header = 'doi_or_id,reason,date\n';
    expect([...parseSuppressions(`${header}10.1234/A,asked,2026-12-31\n`)]).toEqual([
      ['10.1234/a', 'asked'],
    ]);
    expect(() => parseSuppressions(`${header}10.1234/a,,2026-12-31\n`)).toThrow();
  });
});

describe('language review', () => {
  it('filters, asks for each work and appends the decisions', async () => {
    await crossref('10.1234/1', { title: ['History of the language'], abstract: ABSTRACT });
    await crossref('10.1234/2', { title: ['Theory of the novel'], abstract: ABSTRACT });
    await crossref('10.1234/3', { title: ['Methods of the study'], abstract: ABSTRACT });
    await crossref('10.1234/4', {
      title: ['Особенности развития литературного языка'],
      abstract: ABSTRACT,
    });
    await crossref('10.1234/5');
    const { articles } = await decideWorks(store, decisions);
    expect(selectForReview(articles)).toHaveLength(4);
    expect(selectForReview(articles, 'ru-title').map(({ work }) => work.key)).toEqual([
      '10.1234/4',
    ]);
    expect(() => selectForReview(articles, 'x')).toThrow('Unknown group');

    const directory = mkdtempSync(join(tmpdir(), 'review-'));
    try {
      const path = join(directory, 'language-review.csv');
      writeFileSync(path, 'doi_or_record_id,decision,date\n10.9/z,az,2026-01-01');
      const keys = ['x', 'a', 's', 'n', 'q'];
      let shown = '';
      const counts = await reviewWorks(
        selectForReview(articles),
        { write: (text) => (shown += text), readKey: async () => keys.shift() ?? 'q' },
        (key, decision) => appendLanguageDecision(path, key, decision, '2026-12-31'),
      );
      expect(counts).toEqual({ az: 1, not_az: 1, skipped: 1 });
      expect(shown).toContain(ABSTRACT);
      expect(readFileSync(path, 'utf8')).toBe(
        'doi_or_record_id,decision,date\n10.9/z,az,2026-01-01\n' +
          '10.1234/1,az,2026-12-31\n10.1234/3,not_az,2026-12-31\n',
      );
      expect(() => parseLanguageDecisions(readFileSync(path, 'utf8'))).not.toThrow();
    } finally {
      rmSync(directory, { recursive: true });
    }
  });
});

describe('chooseAbstracts', () => {
  it('separates a mixed Russian + Azerbaijani + English abstract into abstract and abstractAlt', () => {
    const mixed =
      'В статье представлены результаты исследования фона преморбидных заболеваний у больных острым гепатитом В. ' +
      'Таким образом, хронические заболевания являются факторами риска развития осложнений у больных острым гепатитом В. ' +
      'Məqalədə kəskin B virus hepatitli xəstələrdə premorbid fon xəstəliklərinin rolu öyrənilmişdir. ' +
      'Buna görə də yanaşı gedən xəstəliklərə xüsusi diqqət yetirmək lazımdır. ' +
      'The article presents the results of a study investigating the role of premorbid diseases in patients with acute hepatitis B. ' +
      'Therefore, it is necessary to pay special attention to autoimmune and allergic diseases.';

    const result = chooseAbstracts([{ text: mixed, source: 'crossref' }]);
    expect(result.outcome).toBe('split');
    expect(result.abstractSource).toBe('crossref');
    expect(result.abstract).toContain('Məqalədə kəskin B virus hepatitli');
    expect(result.abstract).not.toContain('острым гепатитом');
    expect(result.abstract).not.toContain('The article presents');
    expect(result.abstractAlt.map((item) => item.lang)).toEqual(['ru', 'en']);
    expect(result.abstractAlt[0]!.text).toContain('острым гепатитом');
    expect(result.abstractAlt[1]!.text).toContain('The article presents');
  });
});
