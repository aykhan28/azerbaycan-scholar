-- Adds works.doi_alt, a JSON array with the other DOIs of an article that was registered more
-- than once, and lets dates stop at the month or the year when the publisher states no more.
-- SQLite cannot change a CHECK constraint, so the table is rebuilt. The runner turns foreign
-- key enforcement off meanwhile and verifies all references before committing.

CREATE TABLE works_new (
  id TEXT PRIMARY KEY,
  doi TEXT CHECK (doi = lower(doi)),
  doi_alt TEXT NOT NULL DEFAULT '[]',
  openalex_id TEXT,
  source_id TEXT NOT NULL REFERENCES sources (id),
  title TEXT NOT NULL,
  title_alt TEXT NOT NULL DEFAULT '[]',
  abstract TEXT,
  abstract_alt TEXT NOT NULL DEFAULT '[]',
  abstract_source TEXT CHECK (abstract_source IN ('crossref', 'openalex', 'oai')),
  language TEXT NOT NULL DEFAULT 'az' CHECK (language = 'az'),
  language_confidence REAL,
  language_source TEXT NOT NULL
    CHECK (language_source IN ('detector', 'openalex', 'crossref', 'manual', 'landing')),
  date_received TEXT CHECK (
    date_received LIKE '____-__-__' OR date_received LIKE '____-__' OR date_received LIKE '____'
  ),
  date_accepted TEXT CHECK (
    date_accepted LIKE '____-__-__' OR date_accepted LIKE '____-__' OR date_accepted LIKE '____'
  ),
  date_published_online TEXT CHECK (
    date_published_online LIKE '____-__-__' OR date_published_online LIKE '____-__' OR date_published_online LIKE '____'
  ),
  date_published_print TEXT CHECK (
    date_published_print LIKE '____-__-__' OR date_published_print LIKE '____-__' OR date_published_print LIKE '____'
  ),
  pub_year INTEGER,
  volume TEXT,
  issue TEXT,
  pages TEXT,
  article_number TEXT,
  landing_url TEXT,
  license TEXT,
  keywords TEXT NOT NULL DEFAULT '[]',
  type TEXT NOT NULL DEFAULT 'article',
  suppressed INTEGER NOT NULL DEFAULT 0 CHECK (suppressed IN (0, 1)),
  suppressed_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO works_new (
  id, doi, openalex_id, source_id, title, title_alt, abstract, abstract_alt, abstract_source,
  language, language_confidence, language_source, date_received, date_accepted,
  date_published_online, date_published_print, pub_year, volume, issue, pages, article_number,
  landing_url, license, keywords, type, suppressed, suppressed_reason, created_at, updated_at
)
SELECT
  id, doi, openalex_id, source_id, title, title_alt, abstract, abstract_alt, abstract_source,
  language, language_confidence, language_source, date_received, date_accepted,
  date_published_online, date_published_print, pub_year, volume, issue, pages, article_number,
  landing_url, license, keywords, type, suppressed, suppressed_reason, created_at, updated_at
FROM works;

DROP TABLE works;
ALTER TABLE works_new RENAME TO works;

CREATE UNIQUE INDEX works_doi_key ON works (doi);
CREATE INDEX works_source_id_idx ON works (source_id);
CREATE INDEX works_pub_year_idx ON works (pub_year);
