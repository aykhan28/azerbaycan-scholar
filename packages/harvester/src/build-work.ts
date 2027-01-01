import {
  CONFIDENT,
  cyrillicToLatin,
  detectTextLanguage,
  fixMixedScript,
  splitAbstract,
  titleKey,
} from '@azerbaycan-scholar/normalize';
import type { LocalizedText, WorkAuthor, WorkInput } from '@azerbaycan-scholar/store';
import { personKey, sharePeople, type HarvestedAuthor } from './authors.ts';
import { isFileUrl } from './landing-page.ts';
import { hasPlaceholderPages, type MergedWork } from './merge-duplicates.ts';
import { doiUrl, type HarvestedWork } from './work-metadata.ts';

export const HIDDEN_EMAIL = '[e-poçt gizlədildi]';
const EMAIL = /[\p{L}\p{N}._%+-]+\s?@\s?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

export function hideEmails(text: string): string {
  return text.replace(EMAIL, HIDDEN_EMAIL);
}

const languageOf = (text: string) => detectTextLanguage(text).language ?? 'und';

/**
 * Puts the Azerbaijani title first. Without one, the main title stays: it may be a translation,
 * or a short Azerbaijani title that the detector does not recognize. `original` is the title on a
 * page that states Azerbaijani as the language of the article.
 */
export function chooseTitles(
  titles: string[],
  original: string | null = null,
): { title: string; titleAlt: LocalizedText[] } {
  const seen = new Set<string>();
  const distinct = titles.filter((title) => seen.size !== seen.add(titleKey(title)).size);
  const [main = ''] = distinct;
  const azerbaijani = distinct
    .map((title) => ({ title, guess: detectTextLanguage(title) }))
    .filter(({ guess }) => guess.language === 'az');
  const recognized = azerbaijani.find(({ guess }) => guess.confidence >= CONFIDENT);
  const stated = distinct.find(
    (title) => original !== null && titleKey(title) === titleKey(original),
  );
  const title =
    languageOf(main) === 'az'
      ? main
      : ((recognized ?? azerbaijani[0])?.title ??
        (stated && languageOf(stated) === 'und' ? stated : main));
  return {
    title,
    titleAlt: distinct
      .filter((other) => other !== title)
      .map((text) => ({ lang: languageOf(text), text }))
      // Another Azerbaijani title is no translation: a misspelling, or an affiliation.
      .filter(({ lang }) => lang !== 'az'),
  };
}

export type AbstractSplitOutcome = 'none' | 'split' | 'line-broken' | 'unchanged';

export interface ChosenAbstracts extends Pick<
  WorkInput,
  'abstract' | 'abstractAlt' | 'abstractSource'
> {
  outcome: AbstractSplitOutcome;
}

/**
 * Picks the Azerbaijani abstract as `abstract` and other languages as `abstractAlt`.
 * When a single harvested abstract joins multiple languages, `splitAbstract` separates confident
 * blocks into their respective language fields or adds line breaks at uncertain switches.
 */
export function chooseAbstracts(abstracts: HarvestedWork['abstracts']): ChosenAbstracts {
  if (abstracts.length === 0) {
    return { abstract: null, abstractAlt: [], abstractSource: null, outcome: 'none' };
  }
  const candidates: { text: string; source: 'crossref' | 'openalex'; lang: string }[] = [];
  let outcome: AbstractSplitOutcome = 'unchanged';

  for (const { text, source } of abstracts) {
    const clean = hideEmails(text);
    const result = splitAbstract(clean);
    if (result.status === 'split') {
      outcome = 'split';
      for (const block of result.blocks) {
        candidates.push({ text: block.text, source, lang: block.lang });
      }
    } else if (result.status === 'line-broken') {
      if (outcome !== 'split') outcome = 'line-broken';
      candidates.push({
        text: result.text,
        source,
        lang: detectTextLanguage(clean).language ?? 'az',
      });
    } else {
      // Only a few short ones are not recognized; they are not worth hiding as "unknown language".
      candidates.push({
        text: clean,
        source,
        lang: detectTextLanguage(clean).language ?? 'az',
      });
    }
  }

  const main = candidates.find(({ lang }) => lang === 'az');
  const abstractAlt: LocalizedText[] = [];
  for (const { lang, text } of candidates) {
    // Both APIs often have the same translation; the first one, from Crossref, is cleaner.
    if (lang !== 'az' && !abstractAlt.some((other) => other.lang === lang)) {
      abstractAlt.push({ lang, text });
    }
  }
  return {
    abstract: main?.text ?? null,
    abstractAlt,
    abstractSource: main?.source ?? null,
    outcome,
  };
}

/** OpenAlex's order, with what only Crossref states about the same person. */
export function mergeAuthors(
  openalex: HarvestedAuthor[],
  crossref: HarvestedAuthor[],
): WorkAuthor[] {
  const rest = [...crossref];
  // OpenAlex sometimes has the authors of another article; Crossref has them from the publisher.
  const wrong = crossref.length > 0 && !sharePeople(openalex, crossref);
  const authors = (wrong ? [] : openalex).map((author) => {
    const index = rest.findIndex((other) => personKey(other.name) === personKey(author.name));
    const match = index < 0 ? undefined : rest.splice(index, 1)[0];
    return {
      ...author,
      given: match?.given ?? null,
      family: match?.family ?? null,
      orcid: match?.orcid ?? author.orcid,
      affiliation: author.affiliation ?? match?.affiliation ?? null,
    };
  });
  // When the lists have the same length, an unmatched name is another spelling, not a person more.
  if (wrong || crossref.length > openalex.length) authors.push(...rest);
  return authors.map(({ name, raw, split, given, family, orcid, affiliation }) => ({
    name,
    nameRaw: raw,
    nameSplit: split,
    // Some records repeat the whole name in both fields.
    given: given === family ? null : given,
    family: given === family ? null : family,
    nameLatin: cyrillicToLatin(fixMixedScript(name)) || null,
    orcid,
    affiliationRaw: affiliation && hideEmails(affiliation),
  }));
}

/** The article page if a source gives one, else the DOI. Never the address of a file. */
function chooseLandingUrl(work: HarvestedWork): string | null {
  const page = work.urls.find((url) => URL.canParse(url) && !isFileUrl(url));
  return page ?? (work.rawDoi === null ? null : doiUrl(work.rawDoi));
}

export interface WorkLanguage {
  confidence: number | null;
  source: WorkInput['languageSource'];
}

/** Turns a merged article into a row of `works`. `pageTitles` come from its landing page. */
export function buildWork(
  { work, duplicates }: MergedWork,
  language: WorkLanguage,
  pageTitles: string[] = [],
): WorkInput {
  const all = [work, ...duplicates];
  const first = <T>(read: (member: HarvestedWork) => T | null): T | null =>
    all.map(read).find((value) => value !== null) ?? null;
  const withAuthors = all.find(
    (member) => member.openalexAuthors.length + member.crossrefAuthors.length > 0,
  );
  // The page of the article is the best place for its original title, so it comes before the rest.
  const titles = [
    work.title ?? '',
    ...pageTitles,
    ...all.flatMap(({ title, otherTitles }) => [title ?? '', ...otherTitles]),
  ];
  // Subtitles count only as translations: a real subtitle is part of the title, not another one.
  const { title, titleAlt } = chooseTitles(
    titles.filter((text) => titleKey(text) !== ''),
    language.source === 'landing' ? (pageTitles[0] ?? null) : null,
  );
  const translations = all
    .flatMap(({ subtitles }) => subtitles)
    .map((text) => ({ lang: languageOf(text), text }))
    .filter(({ lang }) => lang !== 'und' && lang !== languageOf(title))
    .filter(({ lang }) => !titleAlt.some((other) => other.lang === lang));

  const { abstract, abstractAlt, abstractSource } = chooseAbstracts(
    all.flatMap(({ abstracts }) => abstracts),
  );

  return {
    doi: work.doi,
    doiAlt: duplicates.map(({ doi }) => doi).filter((doi) => doi !== null),
    openalexId: first((member) => member.openalexId),
    sourceId: work.sourceId,
    title,
    titleAlt: [...titleAlt, ...translations],
    abstract,
    abstractAlt,
    abstractSource,
    languageConfidence: language.confidence,
    languageSource: language.source,
    dateReceived: first((member) => member.dateReceived),
    dateAccepted: first((member) => member.dateAccepted),
    datePublishedOnline: first((member) => member.datePublishedOnline),
    datePublishedPrint: first((member) => member.datePublishedPrint),
    pubYear: work.pubYear,
    volume: first((member) => member.volume),
    issue: first((member) => member.issue),
    pages: first((member) => (hasPlaceholderPages(member) ? null : member.pages)),
    articleNumber: first((member) => member.articleNumber),
    landingUrl: chooseLandingUrl(work),
    license: first((member) => member.license),
    // OpenAlex's keywords are assigned by a model, not by the authors, so they are left out.
    keywords: [],
    type: work.type,
    authors: withAuthors
      ? mergeAuthors(withAuthors.openalexAuthors, withAuthors.crossrefAuthors)
      : [],
  };
}
