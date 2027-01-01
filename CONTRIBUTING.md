# Contributing to Azerbaycan Scholar

Thank you for helping make Azerbaijani-language research easier to find.

## Core rules

Before contributing data or code, please keep these project rules in mind:

- **Azerbaijani-language works only.** Journals may be based in Azerbaijan or abroad and may
  publish in several languages, but only works whose main text is in Azerbaijani are indexed.
- **Metadata and links only — no PDFs, ever.** Never add code or data that downloads, caches,
  proxies, mirrors, or links directly to PDF files or full texts. Every work links to the
  original publisher page.
- **Stable IDs.** Journal `id` values in `data/sources.csv` are part of permanent URLs
  (`/sources/<id>/`). Never rename or reuse an existing `id`.

## Adding a journal

You can suggest a journal in two ways:

1. **Open an issue** using the
   [Add my journal](https://github.com/aykhan28/azerbaycan-scholar/issues/new?template=add-journal.yml)
   form — no Git or coding required.
2. **Open a pull request** adding a row to `data/sources.csv` (or correcting an existing field in
   `data/sources.overrides.csv`).

### Columns of `data/sources.csv`

| Column               | Required | Description                                                                     |
| -------------------- | -------- | ------------------------------------------------------------------------------- |
| `id`                 | Yes      | Lowercase ASCII slug (`a-z`, `0-9`, `-`), unique and permanent once published.  |
| `type`               | Yes      | `journal` (conferences and repositories come in later releases).                |
| `name_original`      | Yes      | Official journal name in its primary script.                                    |
| `name_latin`         | No       | Latin/English name if different from `name_original`.                           |
| `publisher`          | No       | University, academy, or publisher name.                                         |
| `country`            | No       | ISO-2 country code (e.g. `AZ`, `TR`, `RU`).                                     |
| `issns`              | For auto | One or more ISSNs separated by `; ` (e.g. `2218-6867; 2218-8622`).              |
| `doi_prefix`         | No       | Verified Crossref prefix starting with `10.` (leave empty if unverified).       |
| `openalex_source_id` | No       | Optional OpenAlex ID (`S...`); resolved automatically by ISSN during harvest.   |
| `homepage_url`       | No       | Official journal homepage (`https://...`), never a PDF link.                    |
| `platform`           | Yes      | `ojs`, `own_site`, or `unknown`.                                                |
| `oai_endpoint`       | No       | Verified OAI-PMH endpoint URL (leave empty if untested).                        |
| `aak_recognized`     | Yes      | `true` or `false`.                                                              |
| `aak_fields`         | No       | One or more AAK fields separated by `; ` (e.g. `Texnika elmləri; Yer elmləri`). |
| `harvest_method`     | Yes      | `openalex_crossref`, `openalex`, `oai_pmh`, or `manual`.                        |
| `active`             | Yes      | `true` to include in scheduled harvests, `false` to pause.                      |
| `notes`              | No       | Optional free-text notes.                                                       |

If you are correcting a row that originally came from `data/inventory/`, add an override line
(`id,field,value`) to `data/sources.overrides.csv` as well so `pnpm sources:build` preserves your
correction.

Verify your CSV changes locally:

```bash
pnpm store:migrate
pnpm harvest sources:sync
pnpm test
```

## Requesting a correction or takedown

- **Incorrect metadata:** open a
  [Correct a record](https://github.com/aykhan28/azerbaycan-scholar/issues/new?template=correct-record.yml)
  issue.
- **Record removal (takedown):** open a
  [Remove a record](https://github.com/aykhan28/azerbaycan-scholar/issues/new?template=remove-record.yml)
  issue or email `aykhanshirinzade28@gmail.com`. Maintainers record approved removals with
  `pnpm admin suppress <doi|id> --reason "..."`, which writes to `data/decisions/suppressed.csv`.

## Local development

Requirements: Node.js 22 (22.18+) and [pnpm](https://pnpm.io/installation).

```bash
pnpm install
pnpm store:migrate
pnpm harvest sources:sync
pnpm --filter web fixtures     # loads small sample works into an empty database
pnpm --filter web build        # static export + Pagefind index
pnpm --filter web check        # checks pages, sources, and zero PDF links
pnpm --filter web preview      # http://localhost:3000/azerbaycan-scholar/
```

Before opening a pull request, run all checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

Commit messages are written in English, imperative mood (e.g. `Add journal metadata for ...`).
