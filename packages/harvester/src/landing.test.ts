import { describe, expect, it } from 'vitest';
import { groupWorks, pickSpread } from './landing-groups.ts';
import { articlePageUrl, createLandingFetcher, isFileUrl } from './landing-page.ts';
import { toLandingRecord } from './landing-records.ts';
import { extractSignals, languageCode, readSignals, statedLanguage } from './landing-signals.ts';
import { parseLandingSites } from './landing-sites.ts';
import { parseLanguageDecisions } from './language-decisions.ts';
import { resolveLanguage } from './resolve-language.ts';
import { parseRobots } from './robots.ts';
import type { WorkMetadata } from './work-metadata.ts';

const BOT = 'AzerbaycanScholarBot';
const at = (path: string) => new URL(path, 'https://journal.example');

describe('parseRobots', () => {
  it('uses the longest matching rule of the "*" group', () => {
    const policy = parseRobots(
      '# note\nUser-agent: Other\nDisallow: /\n\nUser-agent: *\nCrawl-delay: 7\nDisallow: /article/\nAllow: /article/view/\nDisallow: /*.pdf$',
      BOT,
    );
    expect(policy.crawlDelayMs).toBe(7000);
    expect(policy.allows(at('/article/view/5'))).toBe(true);
    expect(policy.allows(at('/article/edit'))).toBe(false);
    expect(policy.allows(at('/files/a.pdf'))).toBe(false);
    expect(policy.allows(at('/files/a.pdf?x=1'))).toBe(true);
  });

  it('prefers rules for our bot, and reads an empty Disallow as no limit', () => {
    const own = parseRobots(
      'User-agent: *\nDisallow:\n\nUser-agent: azerbaycanscholarbot\nDisallow: /',
      BOT,
    );
    expect(own.allows(at('/'))).toBe(false);
    expect(parseRobots('User-agent: *\nDisallow:', BOT).allows(at('/x'))).toBe(true);
  });
});

type Reply = [status: number, body?: string, headers?: Record<string, string>];

function setup(replies: Record<string, Reply>) {
  let time = 0;
  const requests: { url: string; time: number }[] = [];
  const fetcher = createLandingFetcher({
    bot: BOT,
    userAgent: `${BOT}/test`,
    hostIntervalMs: 4000,
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
    fetch: async (input) => {
      const url = String(input);
      requests.push({ url, time });
      const [status, body = '', headers = {}] = replies[url] ?? [404];
      return new Response(body, { status, headers: { 'content-type': 'text/html', ...headers } });
    },
  });
  return { fetcher, requests };
}

describe('createLandingFetcher', () => {
  it('follows redirects, checks robots.txt on each host and spaces requests', async () => {
    const { fetcher, requests } = setup({
      'https://doi.example/10.1/a': [302, '', { location: 'https://journal.example/view/1' }],
      'https://journal.example/view/1': [200, '<html lang="az"></html>'],
      'https://journal.example/view/2': [200, '<html></html>'],
    });
    expect(await fetcher.open('https://doi.example/10.1/a')).toMatchObject({
      status: 'page',
      url: 'https://journal.example/view/1',
    });
    await fetcher.open('https://journal.example/view/2');
    const journal = requests.filter(({ url }) => url.startsWith('https://journal.example'));
    expect(journal.map(({ url }) => new URL(url).pathname)).toEqual([
      '/robots.txt',
      '/view/1',
      '/view/2',
    ]);
    expect((journal[1]?.time ?? 0) - (journal[0]?.time ?? 0)).toBeGreaterThanOrEqual(4000);
    expect((journal[2]?.time ?? 0) - (journal[1]?.time ?? 0)).toBeGreaterThanOrEqual(4000);
  });

  it('never requests a PDF, and does not read other files', async () => {
    const { fetcher, requests } = setup({
      'https://doi.example/1': [302, '', { location: 'https://journal.example/pdf/1.pdf' }],
      'https://journal.example/file': [200, 'data', { 'content-type': 'application/pdf' }],
    });
    expect(await fetcher.open('https://doi.example/1')).toMatchObject({ status: 'pdf' });
    expect(requests.some(({ url }) => url.endsWith('.pdf'))).toBe(false);
    expect(await fetcher.open('https://journal.example/file')).toMatchObject({ status: 'pdf' });
    expect(isFileUrl('https://j.example/index.php/x/article/download/5/3')).toBe(true);
    expect(isFileUrl('https://drive.google.com/file/d/1/view')).toBe(true);
  });

  it('obeys robots.txt and stays away when it cannot be read', async () => {
    const { fetcher, requests } = setup({
      'https://a.example/robots.txt': [200, 'User-agent: *\nDisallow: /view'],
      'https://b.example/robots.txt': [500],
    });
    expect(await fetcher.open('https://a.example/view/1')).toMatchObject({ status: 'robots' });
    expect(await fetcher.open('https://b.example/view/1')).toMatchObject({ status: 'robots' });
    expect(requests).toHaveLength(2);
  });

  it.each([
    ['a refusal', { 'https://a.example/1': [403] as Reply }],
    ['a bot check', { 'https://a.example/1': [200, '<title>Just a moment...</title>'] as Reply }],
    ['a login page', { 'https://a.example/1': [302, '', { location: '/login?next=1' }] as Reply }],
  ])('leaves the host after %s', async (_name, replies) => {
    const { fetcher, requests } = setup({ ...replies, 'https://a.example/2': [200, 'x'] });
    expect(await fetcher.open('https://a.example/1')).toMatchObject({ status: 'blocked' });
    const before = requests.length;
    expect(await fetcher.open('https://a.example/2')).toMatchObject({ status: 'blocked' });
    expect(requests).toHaveLength(before);
  });
});

describe('articlePageUrl', () => {
  it.each([
    [
      'https://j.example/index.php/x/article/view/59/65',
      'https://j.example/index.php/x/article/view/59',
    ],
    ['https://j.example/sr/article/view/411/264', 'https://j.example/sr/article/view/411'],
    ['https://cyberleninka.ru/article/n/ad/pdf', 'https://cyberleninka.ru/article/n/ad'],
    ['https://j.example/x/article/view/59', 'https://j.example/x/article/view/59'],
    ['https://j.example/meqale/2024/65', 'https://j.example/meqale/2024/65'],
  ])('turns %s into %s', (address, page) => {
    expect(articlePageUrl(address)).toBe(page);
  });

  it('knows other files by their address', () => {
    expect(isFileUrl('https://j.example/meqale/ad/pdf')).toBe(true);
    expect(isFileUrl('https://j.example/uploads/files/2024-02/12-18.pd')).toBe(true);
  });
});

describe('landing page signals', () => {
  it('reads every kind of signal as the page states it', () => {
    const signals = extractSignals(`<html lang="en-US"><head>
      <meta name="citation_language" content="az"/>
      <meta name="DC.Language" xml:lang="en" content="aze"/>
      <meta property="og:locale" content="en_US"/>
      <meta name="citation_author_email" content="someone"/>
      <script type="application/ld+json">{"@graph":[{"inLanguage":{"name":"Azerbaijani"}}]}</script>
      </head><body><p>Dil: Azərbaycan dili</p>
      <a class="obj_galley_link pdf" href="/x">PDF (Azerbaijani)</a></body></html>`);
    expect(signals.meta.map(({ name }) => name)).not.toContain('citation_author_email');
    expect(signals.statements).toEqual(['Dil: Azərbaycan dili']);
    expect(readSignals(signals)).toEqual({
      citation_language: ['az'],
      'dc.language': ['az'],
      'json-ld': ['az'],
      statement: ['az'],
      'file label': ['az'],
      'og:locale': ['en'],
      'html lang': ['en'],
    });
  });

  it('does not take a language menu or a plain page for a statement', () => {
    const page =
      '<html><body><div>Language: English Azərbaycan Русский</div><a class="file">PDF</a>';
    expect(readSignals(extractSignals(page))).toEqual({});
  });

  it.each([
    ['az-AZ', 'az'],
    ['aze', 'az'],
    ['az scheme="ISO639-1"', 'az'],
    ['Azərbaycanca', 'az'],
    ['ru_RU', 'ru'],
    ['İngilis', null],
    ['English', 'en'],
    ['', null],
  ])('reads %j as %j', (value, code) => {
    expect(languageCode(value)).toBe(code);
  });
});

describe('sample', () => {
  const work = (
    key: string,
    sourceId: string,
    fields: Partial<WorkMetadata> = {},
  ): WorkMetadata => ({
    key,
    sourceId,
    title: 'History of the literary language',
    otherTitles: [],
    abstract: null,
    url: `https://journal.example/${key}`,
    isArticle: true,
    ...fields,
  });

  it('groups works by the kind of doubt', () => {
    const abstract = 'Məqalədə ədəbi dilin inkişaf xüsusiyyətləri araşdırılır.';
    const az = Array.from({ length: 12 }, (_, i) =>
      work(`az${i}`, 's', { title: `Ədəbi dilin tarixi və inkişafı ${i}` }),
    );
    const groups = groupWorks([
      ...az,
      work('a', 's', { abstract }),
      work('b', 's', { otherTitles: ['Ədəbi dilin tarixi və inkişafı'] }),
      work('c', 's', { title: 'Особенности развития литературного языка', abstract }),
      work('d', 's'),
      work('e', 'other'),
      work('f', 's', { isArticle: false }),
    ]);
    expect([...groups.values()].map((members) => members.map(({ key }) => key))).toEqual([
      ['a'],
      ['b'],
      ['c'],
      ['d'],
    ]);
  });

  it('spreads over journals and leaves out PDFs', () => {
    const works = [
      ...Array.from({ length: 9 }, (_, i) => work(`a${i}`, 'a')),
      work('b', 'b'),
      work('c', 'c', { url: 'https://journal.example/c.pdf' }),
    ];
    const picked = pickSpread(works, 3, new Map());
    expect(picked.map(({ sourceId }) => sourceId).sort()).toEqual(['a', 'a', 'b']);
    expect(pickSpread(works, 3, new Map())).toEqual(picked);
  });
});

describe('parseLanguageDecisions', () => {
  const header = 'doi_or_record_id,decision,date\n';
  it('reads decisions by normalized DOI or record id', () => {
    const csv = `${header}10.1234/ABC,az,2026-12-31\nopenalex:W1,not_az,2026-12-31\n`;
    expect([...parseLanguageDecisions(csv)]).toEqual([
      ['10.1234/abc', 'az'],
      ['openalex:W1', 'not_az'],
    ]);
  });
  it('rejects unknown decisions and repeated works', () => {
    expect(() => parseLanguageDecisions(`${header}10.1234/a,maybe,2026-12-31`)).toThrow();
    const twice = `${header}10.1234/a,az,2026-12-31\n10.1234/A,az,2026-12-31`;
    expect(() => parseLanguageDecisions(twice)).toThrow('given twice');
  });
});

describe('landing language', () => {
  const page = (url: string, ...languages: string[]) =>
    toLandingRecord(url, {
      status: 'page',
      url,
      html: languages.map((l) => `<meta name="citation_language" content="${l}">`).join(''),
    });
  const sites = parseLandingSites(
    'site,decision,reason,date\ngood.example,trusted,changes,2026-12-31\nbad.example,untrusted,constant,2026-12-31\n',
  );
  const unsure = { language: 'en' as const, confidence: 0.5, reasons: [] };
  const good = 'https://www.good.example/1';

  it('is null when the page contradicts itself or says nothing', () => {
    expect(statedLanguage(extractSignals('<html lang="az"></html>'))).toBeNull();
    const both = page(good, 'az', 'en').signals;
    expect(both && statedLanguage(both)).toBeNull();
  });

  it.each([
    ['az on a trusted site', page(good, 'az'), 'az', 'landing'],
    ['another language on a trusted site', page(good, 'ru'), 'not_az', 'landing'],
    ['a contradiction', page(good, 'az', 'ru'), 'review', 'detector'],
    ['an untrusted site', page('https://bad.example/1', 'az'), 'review', 'detector'],
    ['an unknown site', page('https://new.example/1', 'az'), 'review', 'detector'],
    ['no page', undefined, 'review', 'detector'],
  ])('settles an unclear work by %s', (_name, landing, verdict, source) => {
    expect(resolveLanguage({ decision: undefined, guess: unsure, landing, sites })).toEqual({
      verdict,
      source,
    });
  });

  it('puts the maintainer first, then the landing page, then a confident detector', () => {
    const landing = page(good, 'ru');
    const sure = { language: 'az' as const, confidence: 0.95, reasons: [] };
    expect(resolveLanguage({ decision: 'az', guess: unsure, landing, sites })).toEqual({
      verdict: 'az',
      source: 'manual',
    });
    // 10.36719/2706-6185/55/69-74: an English article registered with Azerbaijani metadata only.
    expect(resolveLanguage({ decision: 'not_az', guess: sure, landing: undefined, sites })).toEqual(
      { verdict: 'not_az', source: 'manual' },
    );
    expect(resolveLanguage({ decision: undefined, guess: sure, landing, sites })).toEqual({
      verdict: 'not_az',
      source: 'landing',
    });
    expect(
      resolveLanguage({ decision: undefined, guess: sure, landing: undefined, sites }),
    ).toEqual({ verdict: 'az', source: 'detector' });
  });

  it('rejects a site given twice', () => {
    const row = 'a.example,trusted,x,2026-12-31\n';
    expect(() => parseLandingSites(`site,decision,reason,date\n${row}${row}`)).toThrow('twice');
  });
});
