import { CONFIDENT, type LanguageGuess } from '@azerbaycan-scholar/normalize';
import { siteOf, type LandingRecord } from './landing-records.ts';
import { statedLanguage } from './landing-signals.ts';
import type { SiteDecision } from './landing-sites.ts';
import type { LanguageDecision } from './language-decisions.ts';

export interface LanguageEvidence {
  decision: LanguageDecision | undefined;
  guess: LanguageGuess;
  landing: LandingRecord | undefined;
  sites: Map<string, SiteDecision>;
}

export interface LanguageVerdict {
  verdict: LanguageDecision | 'review';
  source: 'manual' | 'detector' | 'landing';
}

/**
 * Decides whether a work is Azerbaijani: the maintainer's decision first, then what the landing
 * page states if its site is trusted, then a confident detector. The rest needs a person.
 */
export function resolveLanguage(evidence: LanguageEvidence): LanguageVerdict {
  const { decision, guess, landing, sites } = evidence;
  if (decision) return { verdict: decision, source: 'manual' };
  if (landing?.signals && sites.get(siteOf(landing.finalUrl)) === 'trusted') {
    const stated = statedLanguage(landing.signals);
    if (stated) return { verdict: stated === 'az' ? 'az' : 'not_az', source: 'landing' };
  }
  if (guess.confidence >= CONFIDENT) {
    return { verdict: guess.language === 'az' ? 'az' : 'not_az', source: 'detector' };
  }
  return { verdict: 'review', source: 'detector' };
}
