-- Adds 'landing' to harvest_records.source_api: what the landing page of a work says about
-- itself. SQLite cannot change a CHECK constraint, so the table is rebuilt.
CREATE TABLE harvest_records_new (
  id TEXT PRIMARY KEY,
  source_api TEXT NOT NULL CHECK (source_api IN ('openalex', 'crossref', 'oai', 'landing')),
  external_id TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES sources (id),
  -- UTF-8 JSON, gzip-compressed.
  payload BLOB NOT NULL,
  fetched_at TEXT NOT NULL,
  UNIQUE (source_api, external_id)
);

INSERT INTO harvest_records_new (id, source_api, external_id, source_id, payload, fetched_at)
SELECT id, source_api, external_id, source_id, payload, fetched_at FROM harvest_records;

DROP TABLE harvest_records;
ALTER TABLE harvest_records_new RENAME TO harvest_records;
CREATE INDEX harvest_records_source_id_idx ON harvest_records (source_id);
