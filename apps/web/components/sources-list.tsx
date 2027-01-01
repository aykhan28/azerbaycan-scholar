'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { formatMessage } from '../lib/i18n.ts';
import { collectAakFields, filterSources, type SourceListItem } from '../lib/sources.ts';
import { useLocale } from './locale-provider.tsx';

export function SourcesList({ items }: { items: SourceListItem[] }) {
  const { t } = useLocale();
  const [aakField, setAakField] = useState('');
  const [queryText, setQueryText] = useState('');
  const [onlyWithWorks, setOnlyWithWorks] = useState(false);

  const aakFields = useMemo(() => collectAakFields(items), [items]);
  const withWorksCount = useMemo(() => items.filter((item) => item.workCount > 0).length, [items]);

  // Pick up an initial `?aak_field=` query param if linked from another page.
  useEffect(() => {
    let active = true;
    const syncInitial = async () => {
      const initial = new URLSearchParams(window.location.search).get('aak_field') ?? '';
      await Promise.resolve();
      if (active && initial) setAakField(initial);
    };
    void syncInitial();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(
    () => filterSources(items, { aakField, query: queryText, onlyWithWorks }),
    [items, aakField, queryText, onlyWithWorks],
  );

  const hasFilters = aakField !== '' || queryText.trim() !== '' || onlyWithWorks;

  function updateAakField(next: string) {
    setAakField(next);
    const params = new URLSearchParams();
    if (next) params.set('aak_field', next);
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }

  function clearFilters() {
    updateAakField('');
    setQueryText('');
    setOnlyWithWorks(false);
  }

  return (
    <main className="sources-main" data-pagefind-ignore>
      <h1>{t.sources}</h1>
      <p className="muted">
        {formatMessage(t.sourcesSummary, { total: items.length, withWorks: withWorksCount })}
      </p>

      <section className="search-controls" aria-label={t.filters}>
        <div className="filter-field">
          <label htmlFor="sources-search">{t.sourcesSearchLabel}</label>
          <input
            id="sources-search"
            type="search"
            value={queryText}
            onChange={(event) => setQueryText(event.target.value)}
            placeholder={t.sourcesSearchPlaceholder}
            autoComplete="off"
          />
        </div>

        <div className="filter-field">
          <label htmlFor="sources-aak-filter">{t.filterAakField}</label>
          <select
            id="sources-aak-filter"
            value={aakField}
            onChange={(event) => updateAakField(event.target.value)}
          >
            <option value="">{t.allOptions}</option>
            {aakFields.map(([field, count]) => (
              <option key={field} value={field}>
                {field} ({count})
              </option>
            ))}
          </select>
        </div>

        <div className="filter-checkbox">
          <label>
            <input
              type="checkbox"
              checked={onlyWithWorks}
              onChange={(event) => setOnlyWithWorks(event.target.checked)}
            />{' '}
            {t.onlyWithWorks}
          </label>
        </div>

        {hasFilters && (
          <div className="filter-clear">
            <button type="button" onClick={clearFilters}>
              {t.clearFilters}
            </button>
          </div>
        )}
      </section>

      <div className="search-status" role="status" aria-live="polite">
        {formatMessage(t.sourcesShown, { count: filtered.length })}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <p className="muted">{t.noSourcesMatch}</p>
        </div>
      ) : (
        <ul className="source-list">
          {filtered.map((source) => (
            <li key={source.id} className="source-card">
              <div className="source-card-head">
                <h2>
                  <Link href={`/sources/${source.id}/`} prefetch={false}>
                    {source.nameOriginal}
                  </Link>
                </h2>
                <span className="work-count-badge">
                  {formatMessage(t.worksCount, { count: source.workCount })}
                </span>
              </div>
              {source.nameLatin && source.nameLatin !== source.nameOriginal && (
                <p className="muted source-latin">{source.nameLatin}</p>
              )}
              <p className="result-meta muted">
                {[
                  source.publisher,
                  source.country,
                  source.issns.length > 0 ? `ISSN: ${source.issns.join(', ')}` : null,
                  source.aakRecognized ? t.aakRecognized : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {source.aakFields.length > 0 && (
                <ul className="tag-list" aria-label={t.aakFields}>
                  {source.aakFields.map((field) => (
                    <li key={field}>{field}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
