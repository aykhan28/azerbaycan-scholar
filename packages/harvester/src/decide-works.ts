import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  detectLanguage,
  detectTextLanguage,
  type LanguageGuess,
} from '@azerbaycan-scholar/normalize';
import type { Store } from '@azerbaycan-scholar/store';
import { readLandingRecords, siteOf, type LandingRecord } from './landing-records.ts';
import { statedLanguage } from './landing-signals.ts';
import { ORIGINAL_TITLE_EN } from './landing-groups.ts';
import { parseLandingSites, type SiteDecision } from './landing-sites.ts';
import { parseLanguageDecisions, type LanguageDecision } from './language-decisions.ts';
import { mergeDuplicates, type MergedWork } from './merge-duplicates.ts';
import { resolveLanguage, type LanguageVerdict } from './resolve-language.ts';
import { readWorkMetadata, type HarvestedWork } from './work-metadata.ts';

export const LANGUAGE_DECISIONS_CSV = join('data', 'decisions', 'language-review.csv');
export const LANDING_SITES_CSV = join('data', 'decisions', 'landing-language-sites.csv');

export interface DecidedWork extends MergedWork, LanguageVerdict {
  guess: LanguageGuess;
  /** Titles on the landing page, when it was opened. */
  pageTitles: string[];
}

export interface Decisions {
  languages: Map<string, LanguageDecision>;
  sites: Map<string, SiteDecision>;
}

export function readDecisions(): Decisions {
  return {
    languages: parseLanguageDecisions(readFileSync(LANGUAGE_DECISIONS_CSV, 'utf8')),
    sites: parseLandingSites(readFileSync(LANDING_SITES_CSV, 'utf8')),
  };
}

/**
 * This publisher registers an Azerbaijani title for English articles too, but states the English one
 * as the original title. The maintainer decides these one by one.
 */
function hasEnglishOriginal({ doi, originalTitles }: HarvestedWork): boolean {
  return (
    (doi?.startsWith('10.36719/') ?? false) &&
    originalTitles.some((title) => detectTextLanguage(title).language === 'en')
  );
}

function decide(
  merged: MergedWork,
  landings: Map<string, LandingRecord>,
  { languages, sites }: Decisions,
): DecidedWork {
  const members = [merged.work, ...merged.duplicates];
  const made = new Set(members.flatMap(({ key }) => languages.get(key) ?? []));
  if (made.size > 1) {
    const keys = members.map(({ key }) => key).join(', ');
    throw new Error(`Language decisions differ for one article: ${keys}`);
  }
  const pages = members.flatMap(({ key }) => landings.get(key) ?? []);
  const landing = pages.find(
    ({ signals, finalUrl }) =>
      signals && statedLanguage(signals) && sites.get(siteOf(finalUrl)) === 'trusted',
  );
  const detected = detectLanguage({
    title: merged.work.title,
    abstract: members.find(({ abstract }) => abstract !== null)?.abstract ?? null,
    otherTitles: members.flatMap(({ otherTitles }) => otherTitles),
  });
  const guess =
    detected.language === 'az' && members.some(hasEnglishOriginal)
      ? { ...detected, confidence: 0.5, reasons: [...detected.reasons, ORIGINAL_TITLE_EN] }
      : detected;
  return {
    ...merged,
    ...resolveLanguage({ decision: [...made][0], guess, landing, sites }),
    guess,
    pageTitles: pages.flatMap(({ signals }) =>
      (signals?.meta ?? [])
        .filter(({ name }) => name.toLowerCase() === 'citation_title')
        .map(({ content }) => content.replace(/\s+/g, ' ').trim()),
    ),
  };
}

/** Joins the harvested records into articles and decides which ones are Azerbaijani. */
export async function decideWorks(
  store: Store,
  decisions: Decisions,
  sourceId?: string,
): Promise<{ articles: DecidedWork[]; nonArticles: { sourceId: string }[] }> {
  const works = [...(await readWorkMetadata(store, sourceId)).values()];
  const landings = await readLandingRecords(store);
  return {
    articles: mergeDuplicates(works.filter(({ isArticle }) => isArticle)).map((merged) =>
      decide(merged, landings, decisions),
    ),
    nonArticles: works.filter(({ isArticle }) => !isArticle),
  };
}
