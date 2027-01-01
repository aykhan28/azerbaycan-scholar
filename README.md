# Azerbaycan Scholar

[![CI](https://github.com/aykhan28/azerbaycan-scholar/actions/workflows/ci.yml/badge.svg)](https://github.com/aykhan28/azerbaycan-scholar/actions/workflows/ci.yml)

An open-source, independent search engine for research written in Azerbaijani.

[Live site](https://aykhan28.github.io/azerbaycan-scholar/) · [Azərbaycanca](#azərbaycanca) · [Contributing](CONTRIBUTING.md) · [Moving to a server](docs/MOVING_TO_A_SERVER.md)

> **Live:** <https://aykhan28.github.io/azerbaycan-scholar/> — **13,026** indexed Azerbaijani-language
> works across **284** tracked journals, with client-side Latin/Cyrillic/diacritic-insensitive
> search and one-click citations in 7 formats.

## Highlights

- **Focused on Azerbaijani-language research:** language-filtered metadata from Azerbaijan-based
  and foreign journals, keeping English and Russian translated titles/abstracts searchable.
- **Spelling-tolerant Azerbaijani search:** `Məmmədov`, `Mamedov`, `Мамедов`, and `mammadov` all
  find the same author's works, with filters by year, journal, AAK field, and type.
- **One-click citations:** APA (pre-rendered without JavaScript), MLA, Chicago, Harvard,
  GOST R 7.0.5, BibTeX, and RIS (`.bib`/`.ris` download).
- **Open & respectful:** metadata and publisher links only (zero PDFs hosted), documented takedown
  process (`data/decisions/suppressed.csv`), and weekly automated updates via GitHub Actions.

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

## Quick start (fresh clone)

Requirements: Node.js 22 (22.18 or newer) and [pnpm](https://pnpm.io/installation).

```bash
pnpm install
pnpm store:migrate            # create data/build/scholar.sqlite
pnpm harvest sources:sync     # load data/sources.csv into sources
pnpm --filter web fixtures    # load a few sample works into an empty store
pnpm --filter web build       # static export + Pagefind index into apps/web/out
pnpm --filter web check       # verify pages, sources, and zero PDF links
pnpm --filter web preview     # serve apps/web/out locally
```

The site opens at <http://localhost:3000/azerbaycan-scholar/>. The base path comes
from `NEXT_PUBLIC_BASE_PATH` (default `/azerbaycan-scholar`). Set it to an empty
string to serve from the domain root, and use the same value for `build` and
`preview`.

Every indexed work gets a page at `/works/<id>/` and a small JSON file at `/works/<id>.json`.
Every tracked journal gets a page at `/sources/<id>/`.

### Building with full harvested data

Raw metadata comes from the [OpenAlex](https://openalex.org) and
[Crossref](https://www.crossref.org) APIs and is stored in `data/build/scholar.sqlite`,
which is not in git. You can either download the latest snapshot from the `data-latest`
GitHub Release (once published) into `data/build/scholar.sqlite`, or harvest locally:

```bash
cp .env.example .env          # set HARVESTER_CONTACT_EMAIL and optional OPENALEX_API_KEY
pnpm store:migrate
pnpm harvest sources:sync
pnpm harvest run --api openalex --source <id>   # one journal
pnpm harvest run --api openalex --all --resume  # every journal, continuing an earlier run
pnpm harvest run --api crossref --all --resume
```

Without an OpenAlex API key the harvester still works, but with a tenth of the daily budget
and at most 10,000 works per journal. After each run, `data/build/<api>-report.csv` lists
counts and errors.

Normalization turns raw harvest records into `works`, applies `data/decisions/`, and can be
repeated at any time without re-harvesting:

```bash
pnpm harvest normalize                          # writes data/build/normalize-report.md
pnpm admin language-review --source <id>        # decide works whose language is unclear
pnpm admin suppress <doi|id> --reason "..."     # record a takedown in data/decisions/suppressed.csv
pnpm admin unsuppress <doi|id>                  # remove a takedown from data/decisions/suppressed.csv
```

Manual journal corrections go into `data/sources.overrides.csv` (`id,field,value`);
`pnpm sources:build` rebuilds `data/sources.csv` from `data/inventory/` and applies overrides
last.

### GitHub Pages deployment

[`.github/workflows/harvest-and-deploy.yml`](.github/workflows/harvest-and-deploy.yml) runs
weekly and on manual trigger (`workflow_dispatch`):

1. Enable **Settings → Pages → Source: GitHub Actions** in the repository settings.
2. Add repository secrets: `HARVESTER_CONTACT_EMAIL` (recommended for the polite API pool) and
   `OPENALEX_API_KEY` (optional free key).
3. Run the **Harvest and Deploy** workflow manually (use `skip_harvest: true` to rebuild and
   redeploy quickly from an existing `data-latest` release snapshot without re-harvesting).

### Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
```

## Repository layout

| Path                                       | Contents                                               |
| ------------------------------------------ | ------------------------------------------------------ |
| `apps/web`                                 | Next.js site, exported as static files + Pagefind      |
| `packages/store`                           | SQLite data store: schema, migrations, and queries     |
| `packages/harvester`                       | Harvester and admin CLI (OpenAlex, Crossref, takedown) |
| `packages/normalize`                       | Name keys, transliteration, abstract splitting, lang   |
| `data/sources.csv`                         | Journals to index, with stable IDs                     |
| `data/inventory`                           | Original journal inventory                             |
| `data/decisions`                           | Manual language and takedown decisions                 |
| `docs/MOVING_TO_A_SERVER.md`               | Guide for moving to Next.js server + PostgreSQL later  |
| `.github/workflows/harvest-and-deploy.yml` | Weekly harvest, release snapshot, and Pages deploy     |

## Azərbaycanca

Azerbaycan Scholar Azərbaycan dilində yazılmış elmi işlər üçün açıq mənbəli və
müstəqil axtarış sistemidir.

- **Canlı sayt:** <https://aykhan28.github.io/azerbaycan-scholar/>
- **İndeks:** 284 izlənən jurnal üzrə 13.026 Azərbaycan dilli elmi iş
- **Axtarış:** latın/kiril/diakritik fərqlərinə dözümlü (`Məmmədov`, `Mamedov`, `Мамедов`, `mammadov`), il, jurnal, AAK sahəsi və növ filtrləri
- **İstinadlar:** APA, MLA, Chicago, Harvard, GOST R 7.0.5, BibTeX və RIS biçimlərində bir kliklə kopyalama və yükləmə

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
pnpm store:migrate
pnpm harvest sources:sync
pnpm --filter web fixtures  # boş bazaya nümunə məqalələr yükləyir
pnpm --filter web build     # statik sayt + Pagefind indeksi: apps/web/out
pnpm --filter web preview   # saytı lokal açır
```

Sayt <http://localhost:3000/azerbaycan-scholar/> ünvanında açılır. Yeni jurnal
təklif etmək, səhv bildirmək və ya silinmə tələbi göndərmək üçün
[CONTRIBUTING.md](CONTRIBUTING.md) faylına və ya GitHub Issues bölməsinə baxın.

## License

[MIT](LICENSE).

## Third-party licenses

- **CSL styles and locales** (`apps/web/csl/`): [Citation Style Language](https://citationstyles.org) project — **CC BY-SA 3.0**. See [apps/web/csl/README.md](apps/web/csl/README.md) for upstream commits and attribution.
- **citeproc-js** (used through Citation.js): **CPAL-1.0** or **AGPL-3.0** (Frank Bennett).
- **Citation.js** (`@citation-js/core`, `plugin-csl`, `plugin-bibtex`, `plugin-ris`): **MIT**.
- **Next.js**, **React**, and **Pagefind**: **MIT**.
- **better-sqlite3** and **Zod**: **MIT**.
