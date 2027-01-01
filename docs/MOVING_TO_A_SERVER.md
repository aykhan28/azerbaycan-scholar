# Moving to a Server

Azerbaycan Scholar's first release runs entirely as static files on GitHub Pages (Next.js static
export + SQLite build artifact + client-side Pagefind search). That keeps hosting free and
maintenance minimal while the index is ~13k works (~514 MB static output, 64 MB search index).

This document outlines what changes — and what stays the same — if growth or feature needs justify
moving to a server (Next.js in server mode + PostgreSQL).

## Why move later

The static version accepts four known limits:

1. **No instant takedown:** a suppression in `data/decisions/suppressed.csv` takes effect on the
   next static rebuild.
2. **Prefix-only search:** Pagefind does prefix matching + our `normalize.query()` spelling
   variants, but has no real typo tolerance or semantic ranking.
3. **GitHub Pages size limit:** the published site must stay well under 1 GB (currently ~514 MB).
   Adding OAI-PMH journals, conferences, and repositories will eventually outgrow static export.
4. **Dynamic features:** author profile pages with disambiguation, live API filtering, and
   server-side pagination without rebuilding every HTML page.

## What stays the same

The codebase was structured so the move is small and incremental:

- **URLs do not change:** `/works/<id>/`, `/sources/<id>/`, `/search/?q=`, `/about/`, `/licenses/`,
  and `/works/<id>.json`. Work IDs are deterministic hashes (never autoincrement integers), and
  source IDs are permanent slugs.
- **Data access contract (`packages/store`):** `apps/web` never reads SQLite directly — every query
  goes through the async `Store` interface in `packages/store/src/types.ts` (`getWork`, `listWorks`,
  `countWorks`, `getSource`, `listSources`, etc.).
- **Pure normalization (`packages/normalize`):** Azerbaijani lowercasing, Cyrillic↔Latin
  transliteration, `nameKey`, `query()`, abstract splitting, and language detection are pure ESM
  functions with zero database coupling.
- **Harvester and human decisions:** `packages/harvester`, `data/sources.csv`, and
  `data/decisions/` (`language-review.csv`, `suppressed.csv`) stay unchanged; only the underlying
  `Store` implementation swaps from SQLite to PostgreSQL.

## What changes (three layers)

### 1. PostgreSQL implementation of `packages/store`

The SQL migrations in `packages/store/migrations/` were written in portable SQL (`TEXT`, `INTEGER`,
`REAL`, JSON serialized as `TEXT`, dates as ISO `YYYY-MM-DD` strings).

To add PostgreSQL support:

- Add a `pg` (or `postgres`) client behind `createPostgresStore(pool): Store` implementing the exact
  `Store` interface in `packages/store/src/types.ts`.
- Select the backend in `openStore()` based on `DATABASE_URL` (PostgreSQL when set, SQLite
  otherwise).
- Adapt the small SQLite-only details in the migration runner / queries:
  - `harvest_records.payload`: `BLOB` → `BYTEA` (the same gzipped JSON buffer works as-is).
  - Named parameter syntax `@name` (`better-sqlite3`) → positional `$1, $2, ...` (`pg`).
  - Transactions (`db.transaction(...)`) → `BEGIN` / `COMMIT` / `ROLLBACK` on a pooled client.
- Keep `openTestStore()` on SQLite (or run contract tests against both SQLite and Postgres in CI).

### 2. Server-side search (`apps/web/lib/search.ts` and `/search/`)

Replace Pagefind client-side index loading with a server search route (e.g. `/api/search` or a
Server Component reading `searchParams`):

- **Option A (PostgreSQL only — simplest):** enable `pg_trgm` + `tsvector` on `works`, storing the
  precomputed `spellingVariants(work)` text in an indexed column (`search_variants TEXT`). Query
  with `normalize.query()` variants plus trigram similarity (`%` / `word_similarity`) for typo
  tolerance, and filter directly on `pub_year`, `source_id`, `aak_fields`, and `type` (excluding
  `suppressed = true` and `landing_url IS NULL`).
- **Option B (Dedicated search engine — Meilisearch or Typesense):** sync visible works from
  `normalizeWorks` into a single search index with `spellingVariants` as a searchable field. This
  adds instant typo tolerance and faceted filter counts with minimal SQL tuning.
- Remove `pagefind` from `apps/web/package.json` build script; the `SearchClient` UI and URL shape
  (`/search/?q=&year=&source=&aak_field=&type=&sort=&page=`) stay the same.

### 3. Next.js config and deployment

- In `apps/web/next.config.ts`:
  - Remove `output: 'export'`.
  - Set `NEXT_PUBLIC_BASE_PATH=""` when serving from a custom domain root.
- On `apps/web/app/works/[id]/page.tsx` and `apps/web/app/sources/[id]/page.tsx`:
  - Remove `export const dynamicParams = false` and `generateStaticParams` (or switch to on-demand
    ISR with `revalidate` + `revalidateTag` on normalize/takedown).
  - Serve `/works/[id].json` via an App Router Route Handler instead of `scripts/finish-export.ts`.
- Run `pnpm harvest run` + `pnpm harvest normalize` on a scheduled worker (GitHub Actions against
  the managed Postgres database, or a systemd timer / cron on the server).
- Deploy the Next.js server to any Node.js 22 host (VPS with Caddy/Nginx, Fly.io, Railway, or
  Cloud Run).

## Cutover checklist

1. Provision PostgreSQL and run all migrations in `packages/store/migrations/`.
2. Copy existing rows from `data/build/scholar.sqlite` (`sources`, `harvest_records`, `harvest_runs`,
   `works`, `work_authors`, `language_review`), or load `harvest_records` and run
   `pnpm harvest normalize` to rebuild `works` cleanly.
3. Verify that `suppressed.csv` and `language-review.csv` apply identically.
4. Smoke-test `/works/<id>/`, `/works/<id>.json`, `/sources/<id>/`, `/search/?q=Məmmədov`, and
   instant takedown (`pnpm admin suppress` immediately returns HTTP 404).
5. Point DNS / redirects from the GitHub Pages URL to the new host so existing bookmarks and
   scholarly links keep working.
