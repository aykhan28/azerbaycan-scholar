import { parse } from 'node-html-parser';

/** What a landing page says about language, as written on the page. Never a guess. */
export interface LandingSignals {
  /** All `<meta>` elements with a name or property, in page order. */
  meta: { name: string; content: string; lang?: string }[];
  htmlLang: string | null;
  /** `inLanguage` values of schema.org JSON-LD. */
  jsonLd: string[];
  /** Phrases like "Dil: Azərbaycan". */
  statements: string[];
  /** Labels of the download links, for example "PDF (Azerbaijani)". */
  fileLabels: string[];
}

export const SIGNAL_KINDS = [
  'citation_language',
  'dc.language',
  'json-ld',
  'statement',
  'file label',
  'og:locale',
  'html lang',
] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

/** Signals about the article; the others may only describe the language of the menus. */
export const ARTICLE_SIGNALS: SignalKind[] = [
  'citation_language',
  'dc.language',
  'json-ld',
  'statement',
  'file label',
];

const LANGUAGE_NAMES: [RegExp, string][] = [
  [/az[eə]rba[yi](?:can|jan)|азербайджан|azerice/iu, 'az'],
  [/engl|ingil|англ/iu, 'en'],
  [/russ|\brus|русск/iu, 'ru'],
  [/turkish|türk|турецк/iu, 'tr'],
];
const NAME =
  '(?:azərbaycan(?:ca| dili)?|azerbaijani?|azerbaycan(?:ca| dili)?|english|ingilis(?:cə| dili)?|ingilizce|russian|rus(?: dili|ca)?|русский|английский|азербайджанский|turkish|türkçe|türk(?: dili)?)';
// A list of several languages after the label is a language menu, not a statement.
const STATEMENT = new RegExp(
  `(?:^|[\\s|•])((?:(?:məqalənin|publication|article|yayın|original|full text) )?(?:dili?|language|язык)(?: of (?:the )?(?:article|publication))?\\s*[:：]\\s*${NAME})(?![\\p{L}])(?!\\s*[|/,•-]?\\s*${NAME})`,
  'giu',
);

/** Reduces "az", "aze", "az-AZ" or "Azerbaijani" to one code; null when it names no language. */
export function languageCode(value: string): string | null {
  // Some DergiPark pages write the scheme into the value: az scheme="ISO639-1".
  const text = value.replace(/\s+scheme=.*$/i, '').trim();
  const tag = /^([a-z]{2,3})(?:[-_][a-z\d-_]+)*$/i.exec(text)?.[1]?.toLowerCase();
  if (tag) {
    return { aze: 'az', azj: 'az', eng: 'en', rus: 'ru', tur: 'tr' }[tag] ?? tag;
  }
  return LANGUAGE_NAMES.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

function jsonLdLanguages(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(jsonLdLanguages);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, field]) => {
    if (key !== 'inLanguage') return jsonLdLanguages(field);
    return [field].flat().flatMap((item: unknown) => {
      if (typeof item === 'string') return [item];
      const { name, alternateName } = (item ?? {}) as Record<string, unknown>;
      return [alternateName ?? name].filter((text) => typeof text === 'string');
    });
  });
}

export function extractSignals(html: string): LandingSignals {
  const root = parse(html, { comment: false });
  const meta = root.querySelectorAll('meta').flatMap((element) => {
    const name = element.getAttribute('name') ?? element.getAttribute('property');
    const content = element.getAttribute('content');
    if (!name || !content || /email/i.test(name)) return [];
    const lang = element.getAttribute('xml:lang') ?? element.getAttribute('lang');
    return [{ name, content: content.slice(0, 1000), ...(lang ? { lang } : {}) }];
  });

  const jsonLd = root
    .querySelectorAll('script')
    .filter((script) => script.getAttribute('type')?.toLowerCase() === 'application/ld+json')
    .flatMap((script) => {
      try {
        return jsonLdLanguages(JSON.parse(script.textContent));
      } catch {
        return [];
      }
    });

  const fileLabels = root
    .querySelectorAll('a.obj_galley_link, a.galley-link, a.file')
    .map((link) => link.textContent.replace(/\s+/g, ' ').trim())
    .filter((label) => label !== '');

  for (const element of root.querySelectorAll('script, style, noscript, select')) element.remove();
  const text = root.structuredText.replace(/\s+/g, ' ');
  const statements = [...text.matchAll(STATEMENT)].map((match) => (match[1] ?? '').trim());

  return {
    meta,
    htmlLang: root.querySelector('html')?.getAttribute('lang')?.trim() || null,
    jsonLd,
    statements: [...new Set(statements)],
    fileLabels: [...new Set(fileLabels)],
  };
}

/** The one language a page states for its article, or null: nothing stated, or a contradiction. */
export function statedLanguage(signals: LandingSignals): string | null {
  const found = readSignals(signals);
  const languages = new Set(ARTICLE_SIGNALS.flatMap((kind) => found[kind] ?? []));
  const [language] = languages;
  return languages.size === 1 && language ? language : null;
}

/** The language each kind of signal names. A kind with contradicting values gives several. */
export function readSignals(signals: LandingSignals): Partial<Record<SignalKind, string[]>> {
  const metaValues = (pattern: RegExp) =>
    signals.meta.filter(({ name }) => pattern.test(name)).map(({ content }) => content);
  const values: Record<SignalKind, string[]> = {
    citation_language: metaValues(/^citation_language$/i),
    'dc.language': metaValues(/^dc(?:terms)?\.language$/i),
    'json-ld': signals.jsonLd,
    statement: signals.statements.map((statement) => statement.replace(/^[^:：]*[:：]/, '')),
    // "PDF (Azerbaijani)" says something, "PDF" does not.
    'file label': signals.fileLabels.filter((label) =>
      LANGUAGE_NAMES.some(([pattern]) => pattern.test(label)),
    ),
    'og:locale': metaValues(/^og:locale$/i),
    'html lang': signals.htmlLang ? [signals.htmlLang] : [],
  };
  const result: Partial<Record<SignalKind, string[]>> = {};
  for (const kind of SIGNAL_KINDS) {
    const codes = values[kind].map(languageCode).filter((code) => code !== null);
    if (codes.length > 0) result[kind] = [...new Set(codes)];
  }
  return result;
}
