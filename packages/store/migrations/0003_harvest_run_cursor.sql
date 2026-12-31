-- Where an unfinished run continues: the cursor of the next page to fetch.
ALTER TABLE harvest_runs ADD COLUMN cursor TEXT;
