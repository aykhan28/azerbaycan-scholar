import { query, type QueryVariant } from '@azerbaycan-scholar/normalize';

export type FilterKey = 'year' | 'source' | 'aak_field' | 'type';

export type SearchFilters = Partial<Record<FilterKey, string>>;

export type SortMode = 'relevance' | 'year-desc' | 'year-asc';

export interface PagefindResultMeta {
  title?: string;
  authors?: string;
  source?: string;
  year?: string;
  type?: string;
  abstract?: string;
}

export interface PagefindResultData {
  url: string;
  excerpt: string;
  meta: PagefindResultMeta;
  filters: Record<string, string[]>;
}

export interface PagefindResultStub {
  id: string;
  score: number;
  data: () => Promise<PagefindResultData | null>;
}

export interface MergedResultStub extends PagefindResultStub {
  /**
   * Strong reference to the original object returned by Pagefind. Pagefind 1.6+ registers a
   * `FinalizationRegistry` on that object in Web Worker mode to call `releaseData`; cloning the
   * stub and dropping the original lets GC invalidate `data()` before the user opens page 2.
   */
  readonly sourceStub: PagefindResultStub;
}

export interface PagefindSearchResponse {
  results: PagefindResultStub[];
  filters: Record<string, Record<string, number>>;
}

export interface PagefindApi {
  options?: (opts: { basePath?: string; baseUrl?: string }) => Promise<void>;
  init: () => Promise<void>;
  filters: () => Promise<Record<string, Record<string, number>>>;
  search: (
    term: string | null,
    options?: {
      filters?: Record<string, string>;
      sort?: Record<string, 'asc' | 'desc'>;
    },
  ) => Promise<PagefindSearchResponse>;
}

export interface VariantSearchResult {
  results: MergedResultStub[];
  variants: QueryVariant[];
}

export const PAGE_SIZE = 20;

const VARIANT_MULTIPLIER: Record<QueryVariant['kind'], number> = {
  original: 1,
  lowercase: 1,
  latin: 0.9,
  ascii: 0.9,
  cyrillic: 0.9,
  nameKey: 0.8,
};

/**
 * Deduplicates normalized query variants for Pagefind. Pagefind already folds simple ASCII case,
 * so a `lowercase` variant is only kept when Azerbaijani-aware lowercasing (İ→i, I→ı) differs from
 * default Unicode lowercasing.
 */
export function buildSearchVariants(rawQuery: string): QueryVariant[] {
  const all = query(rawQuery);
  if (all.length === 0) return [];
  const originalLower = all[0]!.text.toLowerCase();
  const kept: QueryVariant[] = [];
  const seen = new Set<string>();

  for (const variant of all) {
    if (variant.kind === 'lowercase' && variant.text === originalLower) continue;
    if (seen.has(variant.text)) continue;
    seen.add(variant.text);
    kept.push(variant);
  }
  return kept;
}

export function cleanFilters(filters: SearchFilters): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ['year', 'source', 'aak_field', 'type'] as const) {
    const value = filters[key]?.trim();
    if (value) out[key] = value;
  }
  return out;
}

function pagefindSort(sort: SortMode): Record<string, 'asc' | 'desc'> | undefined {
  if (sort === 'year-desc') return { year: 'desc' };
  if (sort === 'year-asc') return { year: 'asc' };
  return undefined;
}

function wrapStub(stub: PagefindResultStub, score = stub.score): MergedResultStub {
  return {
    id: stub.id,
    score,
    sourceStub: stub,
    data: () => stub.data(),
  };
}

/**
 * Runs a query across all normalized spelling variants in Pagefind, merges and deduplicates the
 * results, and preserves either relevance ranking or global year sort order.
 */
export async function runVariantSearch(
  pagefind: PagefindApi,
  options: { queryText: string; filters?: SearchFilters; sort?: SortMode },
): Promise<VariantSearchResult> {
  const activeFilters = cleanFilters(options.filters ?? {});
  const sort = options.sort ?? 'relevance';
  const pfSort = pagefindSort(sort);
  const pfOptions = {
    ...(Object.keys(activeFilters).length > 0 ? { filters: activeFilters } : {}),
    ...(pfSort ? { sort: pfSort } : {}),
  };

  const trimmed = options.queryText.trim();
  if (trimmed === '') {
    if (Object.keys(activeFilters).length === 0) {
      return { results: [], variants: [] };
    }
    const response = await pagefind.search(null, pfOptions);
    return { results: response.results.map((stub) => wrapStub(stub)), variants: [] };
  }

  const variants = buildSearchVariants(trimmed);
  if (variants.length === 0) return { results: [], variants: [] };

  const responses = await Promise.all(
    variants.map(async (variant) => ({
      variant,
      response: await pagefind.search(variant.text, pfOptions),
    })),
  );

  // When sorting by year, Pagefind encodes the global sort rank directly in `stub.score`, so we
  // keep `stub.score` unmodified to preserve chronological order across merged variants.
  const byId = new Map<string, MergedResultStub>();
  for (const { variant, response } of responses) {
    const multiplier = sort === 'relevance' ? VARIANT_MULTIPLIER[variant.kind] : 1;
    for (const stub of response.results) {
      const score = stub.score * multiplier;
      const existing = byId.get(stub.id);
      if (!existing || score > existing.score) {
        byId.set(stub.id, wrapStub(stub, score));
      }
    }
  }

  const merged = [...byId.values()].sort((a, b) => b.score - a.score);
  return { results: merged, variants };
}

export function paginateResults<T>(
  items: T[],
  page: number,
  pageSize = PAGE_SIZE,
): { slice: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { slice: items.slice(start, start + pageSize), page: safePage, totalPages };
}

/** Prefixes a root-relative Pagefind URL (`/works/abc/`) with the site basePath if not already set. */
export function withBasePath(url: string, basePath: string): string {
  if (!basePath) return url;
  if (url === basePath || url.startsWith(`${basePath}/`)) return url;
  return `${basePath}${url.startsWith('/') ? url : `/${url}`}`;
}

let loadedPagefind: Promise<PagefindApi> | undefined;

/** Loads the generated `/pagefind/pagefind.js` bundle at runtime in the browser. */
export function loadPagefind(basePath: string): Promise<PagefindApi> {
  if (!loadedPagefind) {
    const scriptUrl = `${basePath}/pagefind/pagefind.js`;
    loadedPagefind = (import(/* webpackIgnore: true */ scriptUrl) as Promise<PagefindApi>)
      .then(async (api) => {
        if (api.options) {
          await api.options({
            basePath: `${basePath}/pagefind/`,
            baseUrl: basePath ? `${basePath}/` : '/',
          });
        }
        await api.init();
        return api;
      })
      .catch((error) => {
        loadedPagefind = undefined;
        throw error;
      });
  }
  return loadedPagefind;
}
