'use client';

import Link from 'next/link';
import { formatMessage, typeLabel } from '../lib/i18n.ts';
import { useLocale } from './locale-provider.tsx';

export interface SourceDetailInfo {
  id: string;
  nameOriginal: string;
  nameLatin: string | null;
  publisher: string | null;
  country: string | null;
  issns: string[];
  homepageUrl: string | null;
  aakRecognized: boolean;
  aakFields: string[];
}

export interface SourceWorkPreview {
  id: string;
  title: string;
  authors: string[];
  pubYear: number | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  type: string;
}

export function SourceDetail(props: {
  source: SourceDetailInfo;
  workCount: number;
  latestWorks: SourceWorkPreview[];
}) {
  const { source, workCount, latestWorks } = props;
  const { locale, t } = useLocale();
  const searchInSourceHref = `/search/?source=${encodeURIComponent(source.nameOriginal)}`;

  return (
    <main className="source-detail-main" data-pagefind-ignore>
      <p className="breadcrumb">
        <Link href="/sources/">← {t.allSources}</Link>
      </p>

      <h1>{source.nameOriginal}</h1>
      {source.nameLatin && source.nameLatin !== source.nameOriginal && (
        <p className="muted">{source.nameLatin}</p>
      )}

      <div className="source-actions">
        {source.homepageUrl && (
          <a className="button" href={source.homepageUrl} target="_blank" rel="noopener">
            {t.visitJournal}
            <span className="visually-hidden"> ({t.newTab})</span>
          </a>
        )}
        {workCount > 0 && (
          <Link className="button-secondary" href={searchInSourceHref}>
            {t.searchInSource}
          </Link>
        )}
      </div>

      <dl>
        {source.publisher && (
          <div>
            <dt>{t.publisher}</dt>
            <dd>{source.publisher}</dd>
          </div>
        )}
        {source.country && (
          <div>
            <dt>{t.country}</dt>
            <dd>{source.country}</dd>
          </div>
        )}
        {source.issns.length > 0 && (
          <div>
            <dt>{t.issn}</dt>
            <dd>{source.issns.join(', ')}</dd>
          </div>
        )}
        {source.aakRecognized && (
          <div>
            <dt>{t.aakRecognized}</dt>
            <dd>{t.yes}</dd>
          </div>
        )}
        {source.aakFields.length > 0 && (
          <div>
            <dt>{t.aakFields}</dt>
            <dd>
              {source.aakFields.map((field, index) => (
                <span key={field}>
                  {index > 0 && ', '}
                  <Link href={`/sources/?aak_field=${encodeURIComponent(field)}`}>{field}</Link>
                </span>
              ))}
            </dd>
          </div>
        )}
        <div>
          <dt>{t.indexedWorks}</dt>
          <dd>{workCount}</dd>
        </div>
      </dl>

      <section aria-labelledby="latest-works">
        <h2 id="latest-works">{t.latestWorks}</h2>
        {latestWorks.length === 0 ? (
          <p className="muted">{t.noWorksInSource}</p>
        ) : (
          <>
            <ol className="search-results">
              {latestWorks.map((work) => {
                const biblio = [
                  work.pubYear ? String(work.pubYear) : null,
                  work.volume ? `${t.volume} ${work.volume}` : null,
                  work.issue ? `${t.issue} ${work.issue}` : null,
                  work.pages ? `${t.pages} ${work.pages}` : null,
                  work.type !== 'article' ? typeLabel(work.type, locale) : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <li key={work.id} className="search-result">
                    <h3>
                      <Link href={`/works/${work.id}/`} prefetch={false}>
                        {work.title}
                      </Link>
                    </h3>
                    {work.authors.length > 0 && (
                      <p className="result-authors">{work.authors.join('; ')}</p>
                    )}
                    {biblio && <p className="result-meta muted">{biblio}</p>}
                  </li>
                );
              })}
            </ol>
            {workCount > latestWorks.length && (
              <p className="source-more">
                <Link href={searchInSourceHref}>
                  {formatMessage(t.viewAllInSearch, { count: workCount })} →
                </Link>
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
