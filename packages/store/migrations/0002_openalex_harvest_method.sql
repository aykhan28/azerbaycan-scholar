-- Adds 'openalex' to sources.harvest_method: journals OpenAlex has but without DOIs.
-- SQLite cannot change a CHECK constraint, so the table is rebuilt. The runner turns foreign
-- key enforcement off meanwhile and verifies all references before committing.

CREATE TABLE sources_new (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('journal', 'conference', 'repository')),
  name_original TEXT NOT NULL,
  name_latin TEXT,
  publisher TEXT,
  country TEXT,
  issns TEXT NOT NULL DEFAULT '[]',
  doi_prefix TEXT,
  openalex_source_id TEXT,
  homepage_url TEXT,
  platform TEXT NOT NULL DEFAULT 'unknown' CHECK (platform IN ('ojs', 'own_site', 'unknown')),
  oai_endpoint TEXT,
  aak_recognized INTEGER NOT NULL DEFAULT 0 CHECK (aak_recognized IN (0, 1)),
  aak_fields TEXT NOT NULL DEFAULT '[]',
  harvest_method TEXT NOT NULL
    CHECK (harvest_method IN ('openalex_crossref', 'openalex', 'oai_pmh', 'manual')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  last_harvested_at TEXT,
  notes TEXT
);

INSERT INTO sources_new (
  id, type, name_original, name_latin, publisher, country, issns, doi_prefix,
  openalex_source_id, homepage_url, platform, oai_endpoint, aak_recognized, aak_fields,
  harvest_method, active, last_harvested_at, notes
)
SELECT
  id, type, name_original, name_latin, publisher, country, issns, doi_prefix,
  openalex_source_id, homepage_url, platform, oai_endpoint, aak_recognized, aak_fields,
  harvest_method, active, last_harvested_at, notes
FROM sources;

DROP TABLE sources;

ALTER TABLE sources_new RENAME TO sources;
