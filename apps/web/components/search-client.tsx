'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { formatMessage, typeLabel } from '../lib/i18n.ts';
import {
  cleanFilters,
  loadPagefind,
  PAGE_SIZE,
  paginateResults,
  runVariantSearch,
  withBasePath,
  type FilterKey,
  type MergedResultStub,
  type PagefindApi,
  type PagefindResultData,
  type SearchFilters,
  type SortMode,
} from '../lib/search.ts';
import { useLocale } from './locale-provider.tsx';

interface FilterFacets {
  year: [string, number][];
  source: [string, number][];
  aak_field: [string, number][];
  type: [string, number][];
}

const EMPTY_FACETS: FilterFacets = { year: [], source: [], aak_field: [], type: [] };

function sortFacets(raw: Record<string, Record<string, number>>): FilterFacets {
  const years = Object.entries(raw.year ?? {}).sort((a, b) => Number(b[0]) - Number(a[0]));
  const byCountThenName = (entries: [string, number][]) =>
    entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'az'));
  return {
    year: years,
    source: byCountThenName(Object.entries(raw.source ?? {})),
    aak_field: byCountThenName(Object.entries(raw.aak_field ?? {})),
    type: byCountThenName(Object.entries(raw.type ?? {})),
  };
}

function readUrlState(): {
  q: string;
  filters: SearchFilters;
  sort: SortMode;
  page: number;
} {
  if (typeof window === 'undefined') {
    return { q: '', filters: {}, sort: 'relevance', page: 1 };
  }
  const params = new URLSearchParams(window.location.search);
  const sortParam = params.get('sort');
  const sort: SortMode =
    sortParam === 'year-desc' || sortParam === 'year-asc' ? sortParam : 'relevance';
  const pageNum = Number.parseInt(params.get('page') ?? '1', 10);
  return {
    q: params.get('q') ?? '',
    filters: cleanFilters({
      year: params.get('year') ?? undefined,
      source: params.get('source') ?? undefined,
      aak_field: params.get('aak_field') ?? undefined,
      type: params.get('type') ?? undefined,
    }),
    sort,
    page: Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1,
  };
}

function syncUrl(q: string, filters: SearchFilters, sort: SortMode, page: number) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams();
  const trimmed = q.trim();
  if (trimmed) params.set('q', trimmed);
  for (const key of ['year', 'source', 'aak_field', 'type'] as const) {
    if (filters[key]) params.set(key, filters[key]);
  }
  if (sort !== 'relevance') params.set('sort', sort);
  if (page > 1) params.set('page', String(page));
  const queryString = params.toString();
  const nextUrl = queryString
    ? `${window.location.pathname}?${queryString}`
    : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);
}

export function SearchClient({ basePath }: { basePath: string }) {
  const { locale, t } = useLocale();
  const [inputValue, setInputValue] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [filters, setFilters] = useState<SearchFilters>({});
  const [sort, setSort] = useState<SortMode>('relevance');
  const [page, setPage] = useState(1);

  const [facets, setFacets] = useState<FilterFacets>(EMPTY_FACETS);
  const [allStubs, setAllStubs] = useState<MergedResultStub[]>([]);
  const [pageItems, setPageItems] = useState<PagefindResultData[]>([]);
  const [loading, setLoading] = useState(false);
  const [indexError, setIndexError] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const pagefindRef = useRef<PagefindApi | null>(null);
  const searchRunRef = useRef(0);
  const pageRunRef = useRef(0);
  const resultsHeadingRef = useRef<HTMLDivElement>(null);

  const ensureIndex = useCallback(async () => {
    if (pagefindRef.current) return pagefindRef.current;
    const api = await loadPagefind(basePath);
    pagefindRef.current = api;
    try {
      const rawFilters = await api.filters();
      setFacets(sortFacets(rawFilters));
    } catch {
      // Facets are optional if index failed to expose them.
    }
    return api;
  }, [basePath]);

  const executeSearch = useCallback(
    async (q: string, nextFilters: SearchFilters, nextSort: SortMode, nextPage: number) => {
      const cleanedFilters = cleanFilters(nextFilters);
      const hasInput = q.trim() !== '' || Object.keys(cleanedFilters).length > 0;
      const runId = ++searchRunRef.current;

      if (!hasInput) {
        setAllStubs([]);
        setPageItems([]);
        setHasSearched(false);
        setLoading(false);
        return;
      }

      setLoading(true);
      setIndexError(false);
      setHasSearched(true);
      try {
        const api = await ensureIndex();
        const { results } = await runVariantSearch(api, {
          queryText: q,
          filters: cleanedFilters,
          sort: nextSort,
        });
        if (searchRunRef.current !== runId) return;
        setAllStubs(results);
        const { slice, page: safePage } = paginateResults(results, nextPage, PAGE_SIZE);
        setPage(safePage);
        const loaded = (await Promise.all(slice.map((stub) => stub.data()))).filter(
          (item): item is PagefindResultData => item !== null,
        );
        if (searchRunRef.current !== runId) return;
        setPageItems(loaded);
        setLoading(false);
      } catch (error) {
        console.error('Search failed:', error);
        if (searchRunRef.current !== runId) return;
        setAllStubs([]);
        setPageItems([]);
        setLoading(false);
        setIndexError(true);
      }
    },
    [ensureIndex],
  );

  // Load initial query state from URL and warm the Pagefind filter facets.
  useEffect(() => {
    let active = true;
    const init = async () => {
      const initial = readUrlState();
      const hasInitial = initial.q.trim() !== '' || Object.keys(initial.filters).length > 0;
      await Promise.resolve();
      if (!active) return;

      setInputValue(initial.q);
      setActiveQuery(initial.q);
      setFilters(initial.filters);
      setSort(initial.sort);
      setPage(initial.page);

      if (hasInitial) {
        await executeSearch(initial.q, initial.filters, initial.sort, initial.page);
      } else {
        await ensureIndex().catch(() => {});
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [ensureIndex, executeSearch]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActiveQuery(inputValue);
    setPage(1);
    syncUrl(inputValue, filters, sort, 1);
    void executeSearch(inputValue, filters, sort, 1);
  }

  function updateFilter(key: FilterKey, value: string) {
    const nextFilters: SearchFilters = { ...filters };
    if (value === '') delete nextFilters[key];
    else nextFilters[key] = value;
    setFilters(nextFilters);
    setPage(1);
    syncUrl(activeQuery, nextFilters, sort, 1);
    void executeSearch(activeQuery, nextFilters, sort, 1);
  }

  function clearAllFilters() {
    setFilters({});
    setPage(1);
    syncUrl(activeQuery, {}, sort, 1);
    void executeSearch(activeQuery, {}, sort, 1);
  }

  function updateSort(nextSort: SortMode) {
    setSort(nextSort);
    setPage(1);
    syncUrl(activeQuery, filters, nextSort, 1);
    void executeSearch(activeQuery, filters, nextSort, 1);
  }

  async function goToPage(nextPage: number) {
    const { slice, page: safePage } = paginateResults(allStubs, nextPage, PAGE_SIZE);
    setPage(safePage);
    syncUrl(activeQuery, filters, sort, safePage);
    const runId = ++pageRunRef.current;
    setLoading(true);
    try {
      const raw = await Promise.all(slice.map((stub) => stub.data()));
      if (pageRunRef.current !== runId) return;
      // If any worker callback expired (e.g. after a worker reset), re-run the search transparently.
      if (raw.some((item) => item === null)) {
        await executeSearch(activeQuery, filters, sort, safePage);
        resultsHeadingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      setPageItems(raw as PagefindResultData[]);
      setLoading(false);
      resultsHeadingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      console.error('Failed to load search page:', error);
      if (pageRunRef.current !== runId) return;
      setLoading(false);
      setIndexError(true);
    }
  }

  const activeFilterCount = Object.keys(cleanFilters(filters)).length;
  const totalResults = allStubs.length;
  const totalPages = Math.max(1, Math.ceil(totalResults / PAGE_SIZE));

  const statusText = indexError
    ? t.searchIndexFailed
    : loading
      ? t.searchLoading
      : hasSearched
        ? totalResults === 0
          ? t.noResults
          : formatMessage(t.resultsCount, { count: totalResults })
        : '';

  return (
    <main className="search-main">
      <h1>{t.search}</h1>

      <form
        className="search-form"
        role="search"
        onSubmit={handleSubmit}
        aria-label={t.searchLabel}
      >
        <label htmlFor="search-input" className="visually-hidden">
          {t.searchLabel}
        </label>
        <input
          id="search-input"
          name="q"
          type="search"
          value={inputValue}
          onChange={(event) => setInputValue(event.target.value)}
          placeholder={t.searchPlaceholder}
          autoComplete="off"
        />
        <button type="submit" className="button">
          {t.searchButton}
        </button>
      </form>

      <section className="search-controls" aria-label={t.filters}>
        <div className="filter-field">
          <label htmlFor="filter-year">{t.filterYear}</label>
          <select
            id="filter-year"
            value={filters.year ?? ''}
            onChange={(event) => updateFilter('year', event.target.value)}
          >
            <option value="">{t.allOptions}</option>
            {facets.year.map(([value, count]) => (
              <option key={value} value={value}>
                {value} ({count})
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-source">{t.filterSource}</label>
          <select
            id="filter-source"
            value={filters.source ?? ''}
            onChange={(event) => updateFilter('source', event.target.value)}
          >
            <option value="">{t.allOptions}</option>
            {facets.source.map(([value, count]) => (
              <option key={value} value={value}>
                {value} ({count})
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-aak">{t.filterAakField}</label>
          <select
            id="filter-aak"
            value={filters.aak_field ?? ''}
            onChange={(event) => updateFilter('aak_field', event.target.value)}
          >
            <option value="">{t.allOptions}</option>
            {facets.aak_field.map(([value, count]) => (
              <option key={value} value={value}>
                {value} ({count})
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-type">{t.filterType}</label>
          <select
            id="filter-type"
            value={filters.type ?? ''}
            onChange={(event) => updateFilter('type', event.target.value)}
          >
            <option value="">{t.allOptions}</option>
            {facets.type.map(([value, count]) => (
              <option key={value} value={value}>
                {typeLabel(value, locale)} ({count})
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="sort-select">{t.sortBy}</label>
          <select
            id="sort-select"
            value={sort}
            onChange={(event) => updateSort(event.target.value as SortMode)}
          >
            <option value="relevance">{t.sortRelevance}</option>
            <option value="year-desc">{t.sortYearDesc}</option>
            <option value="year-asc">{t.sortYearAsc}</option>
          </select>
        </div>

        {activeFilterCount > 0 && (
          <div className="filter-clear">
            <button type="button" onClick={clearAllFilters}>
              {t.clearFilters}
            </button>
          </div>
        )}
      </section>

      <div ref={resultsHeadingRef} className="search-status" role="status" aria-live="polite">
        {statusText}
      </div>

      {!hasSearched && !indexError && <p className="muted">{t.searchPrompt}</p>}

      {hasSearched && !loading && !indexError && totalResults === 0 && (
        <div className="empty-state">
          <p>
            <strong>{t.noResults}</strong>
          </p>
          <p className="muted">{t.noResultsHint}</p>
        </div>
      )}

      {pageItems.length > 0 && (
        <ol className="search-results" start={(page - 1) * PAGE_SIZE + 1}>
          {pageItems.map((item) => {
            const href = withBasePath(item.url, basePath);
            const title = item.meta.title || item.url;
            const authors = item.meta.authors;
            const source = item.meta.source;
            const year = item.meta.year;
            const type = item.meta.type;
            const abstract = item.meta.abstract;
            return (
              <li key={item.url} className="search-result">
                <h2>
                  <a href={href}>{title}</a>
                </h2>
                {authors && <p className="result-authors">{authors}</p>}
                <p className="result-meta muted">
                  {[source, year, type && type !== 'article' ? typeLabel(type, locale) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {abstract && <p className="result-abstract">{abstract}</p>}
              </li>
            );
          })}
        </ol>
      )}

      {hasSearched && !indexError && totalPages > 1 && (
        <nav className="pagination" aria-label={t.paginationLabel}>
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => void goToPage(page - 1)}
          >
            {t.previousPage}
          </button>
          <span className="muted">{formatMessage(t.pageOf, { page, total: totalPages })}</span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => void goToPage(page + 1)}
          >
            {t.nextPage}
          </button>
        </nav>
      )}
    </main>
  );
}
