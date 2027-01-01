# Azerbaycan Scholar

[![CI](https://github.com/aykhan28/azerbaycan-scholar/actions/workflows/ci.yml/badge.svg)](https://github.com/aykhan28/azerbaycan-scholar/actions/workflows/ci.yml)

An open-source, independent search engine for research written in Azerbaijani.

[Azərbaycanca](#azərbaycanca)

> **Status: work in progress.** Harvesting, article pages with citations, client-side
> search, journal pages, the about page, and takedown tools work. GitHub Pages deployment
> is next.

## Purpose

Research published in Azerbaijani is spread across hundreds of journals and is
hard to find in general-purpose search engines. Azerbaycan Scholar aims to make
it searchable in one place, for anyone.

## No PDFs, metadata and links only

The project indexes metadata: title, authors, dates, abstract and identifiers.
Every record links to the original publisher page. It never hosts, caches,
proxies or mirrors full texts or PDFs.

## Scope

Only works whose main text is in Azerbaijani are indexed, from journals based in
Azerbaijan and abroad. The project is not affiliated with any government or
institution.

## How to run

Requirements: Node.js 22 (22.18 or newer) and [pnpm](https://pnpm.io/installation).

```bash
pnpm install
pnpm store:migrate         # create data/build/scholar.sqlite
pnpm --filter web dev       # development server
pnpm --filter web build     # static export + Pagefind search index into apps/web/out
pnpm --filter web preview   # serve apps/web/out locally
```

Every indexed work gets a page at `/works/<id>/` and a small JSON file at `/works/<id>.json`.
`pnpm --filter web check` verifies that no exported page links to or embeds a PDF.
The harvested data is not in git, so CI builds the site from a few fixture works
(`pnpm --filter web fixtures`, only for an empty data store).

The site opens at <http://localhost:3000/azerbaycan-scholar/>. The base path comes
from `NEXT_PUBLIC_BASE_PATH` (default `/azerbaycan-scholar`). Set it to an empty
string to serve from the domain root, and use the same value for `build` and
`preview`.

The list of journals lives in `data/sources.csv`. Its `id` column is used in URLs and
must not change once published.

```bash
pnpm harvest sources:sync   # load data/sources.csv into the data store
pnpm sources:build          # rebuild the CSV from the inventory, keeping existing ids
```

Raw metadata comes from the [OpenAlex](https://openalex.org) and
[Crossref](https://www.crossref.org) APIs and is stored in `data/build/scholar.sqlite`,
which is not in git:

```bash
pnpm store:migrate
pnpm harvest run --api openalex --source <id>   # one journal
pnpm harvest run --api openalex --all --resume  # every journal, continuing an earlier run
pnpm harvest run --api crossref --all --resume
```

Copy `.env.example` to `.env` to set a contact address and a free OpenAlex API key. Without
a key the harvester works, but with a tenth of the daily budget and at most 10,000 works per
journal. After each run, `data/build/<api>-report.csv` lists the counts and errors.

The next step joins these records into works and keeps the Azerbaijani ones. It can be repeated
at any time without harvesting again, and applies the decisions in `data/decisions/`:

```bash
pnpm harvest normalize                          # writes data/build/normalize-report.md
pnpm admin language-review --source <id>        # decide works whose language is unclear
pnpm admin suppress <doi|id> --reason "..."     # record a takedown in data/decisions/suppressed.csv
pnpm admin unsuppress <doi|id>                  # remove a takedown from data/decisions/suppressed.csv
```

Manual corrections go into `data/sources.overrides.csv` (`id,field,value`);
`sources:build` applies them last.

Checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

## Repository layout

| Path                 | Contents                                       |
| -------------------- | ---------------------------------------------- |
| `apps/web`           | Next.js site, exported as static files         |
| `packages/store`     | SQLite data store: schema and queries          |
| `packages/harvester` | Harvester CLI for OpenAlex and Crossref        |
| `packages/normalize` | Name keys, transliteration, language detection |
| `data/sources.csv`   | Journals to index, with stable ids             |
| `data/inventory`     | Original journal inventory                     |
| `data/decisions`     | Manual language and takedown decisions         |

## Azərbaycanca

Azerbaycan Scholar Azərbaycan dilində yazılmış elmi işlər üçün açıq mənbəli və
müstəqil axtarış sistemidir. Layihə hazırlanma mərhələsindədir: məqalə səhifələri,
istinadlar, axtarış, jurnal və haqqında səhifələri işləyir.

### Məqsəd

Azərbaycan dilində elmi işlər yüzlərlə jurnala səpələnib və ümumi axtarış
sistemlərində çətin tapılır. Məqsədimiz onları hər kəs üçün bir yerdə axtarıla
bilən etməkdir.

### PDF yoxdur, yalnız metaməlumatlar və keçidlər

Biz yalnız metaməlumatları (başlıq, müəlliflər, tarixlər, annotasiya,
identifikatorlar) indeksləyir və orijinal nəşrin səhifəsinə keçid veririk. Tam
mətnlər və PDF faylları heç vaxt saxlanılmır və yayılmır.

### Necə işə salmalı

Node.js 22 (22.18 və ya daha yeni) və [pnpm](https://pnpm.io/installation) lazımdır.

```bash
pnpm install
pnpm --filter web build     # statik sayt: apps/web/out
pnpm --filter web preview   # saytı lokal açır
```

Sayt <http://localhost:3000/azerbaycan-scholar/> ünvanında açılır.

## License

[MIT](LICENSE).

## Third-party licenses

- **CSL styles and locales** (`apps/web/csl/`): [Citation Style Language](https://citationstyles.org) project — **CC BY-SA 3.0**. See [apps/web/csl/README.md](apps/web/csl/README.md) for upstream commits and attribution.
- **citeproc-js** (used through Citation.js): **CPAL-1.0** or **AGPL-3.0** (Frank Bennett).
- **Citation.js** (`@citation-js/core`, `plugin-csl`, `plugin-bibtex`, `plugin-ris`): **MIT**.
- **Next.js** and **React**: **MIT**.
- **Pagefind**: **MIT**.
- **better-sqlite3** and **Zod**: **MIT**.
