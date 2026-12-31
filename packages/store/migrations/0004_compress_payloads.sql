-- Payloads are most of the file and shrink to about 28% as gzip. The migration runner provides
-- gzip(); PostgreSQL has no such function, so load the bytes into a BYTEA column there.
CREATE TABLE harvest_records_new (
  id TEXT PRIMARY KEY,
  source_api TEXT NOT NULL CHECK (source_api IN ('openalex', 'crossref', 'oai')),
  external_id TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES sources (id),
  -- UTF-8 JSON, gzip-compressed.
  payload BLOB NOT NULL,
  fetched_at TEXT NOT NULL,
  UNIQUE (source_api, external_id)
);

INSERT INTO harvest_records_new (id, source_api, external_id, source_id, payload, fetched_at)
SELECT id, source_api, external_id, source_id, gzip(payload), fetched_at FROM harvest_records;

DROP TABLE harvest_records;
ALTER TABLE harvest_records_new RENAME TO harvest_records;
CREATE INDEX harvest_records_source_id_idx ON harvest_records (source_id);
