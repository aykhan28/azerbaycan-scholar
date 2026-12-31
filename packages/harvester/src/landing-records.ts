import type { Store } from '@azerbaycan-scholar/store';
import type { LandingOutcome } from './landing-page.ts';
import { extractSignals, type LandingSignals } from './landing-signals.ts';

/** The payload of a "landing" harvest record. The page itself is not kept: it may be full text. */
export interface LandingRecord {
  requestedUrl: string;
  finalUrl: string;
  status: LandingOutcome['status'];
  reason: string | null;
  signals: LandingSignals | null;
}

export function toLandingRecord(requestedUrl: string, outcome: LandingOutcome): LandingRecord {
  const page = outcome.status === 'page';
  return {
    requestedUrl,
    finalUrl: outcome.url,
    status: outcome.status,
    reason: page ? null : outcome.reason,
    signals: page ? extractSignals(outcome.html) : null,
  };
}

export async function readLandingRecords(store: Store): Promise<Map<string, LandingRecord>> {
  const stored = new Map<string, LandingRecord>();
  let afterId: string | undefined;
  for (;;) {
    const records = await store.listHarvestRecords({ sourceApi: 'landing', afterId, limit: 1000 });
    for (const record of records) stored.set(record.externalId, record.payload as LandingRecord);
    if (records.length < 1000) return stored;
    afterId = records.at(-1)?.id;
  }
}

/** The site of an address: its host without "www." */
export function siteOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}
