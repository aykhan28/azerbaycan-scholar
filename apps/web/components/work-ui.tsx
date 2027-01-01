'use client';

import { formatDate } from '../lib/dates.ts';
import { typeLabel, type Messages } from '../lib/i18n.ts';
import { useLocale } from './locale-provider.tsx';

export function WorkText({ k }: { k: keyof Messages }) {
  const { t } = useLocale();
  return <>{t[k]}</>;
}

export interface WorkFactsProps {
  volume: string | null;
  issue: string | null;
  pages: string | null;
  articleNumber: string | null;
  type: string;
  dateReceived: string | null;
  dateAccepted: string | null;
  datePublishedOnline: string | null;
  datePublishedPrint: string | null;
  pubYear: number | null;
  doi: string | null;
}

export function WorkFacts(props: WorkFactsProps) {
  const { locale, t } = useLocale();
  const facts: [string, string | null][] = [
    [t.volume, props.volume],
    [t.issue, props.issue],
    [t.pages, props.pages],
    [t.articleNumber, props.articleNumber],
    [t.type, typeLabel(props.type, locale)],
  ];
  const dates: [string, string | null][] = [
    [t.dateReceived, props.dateReceived],
    [t.dateAccepted, props.dateAccepted],
    [t.datePublishedOnline, props.datePublishedOnline],
    [t.datePublishedPrint, props.datePublishedPrint],
  ];
  const published = props.datePublishedOnline ?? props.datePublishedPrint;
  if (!published && props.pubYear) dates.push([t.year, String(props.pubYear)]);

  return (
    <dl data-pagefind-ignore>
      {[
        ...facts,
        ...dates.map(([label, date]) => [label, date && formatDate(date, locale)] as const),
      ].map(
        ([label, value]) =>
          value && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
      {props.doi && (
        <div>
          <dt>DOI</dt>
          <dd>
            <a href={`https://doi.org/${encodeURI(props.doi)}`}>{props.doi}</a>
          </dd>
        </div>
      )}
    </dl>
  );
}
