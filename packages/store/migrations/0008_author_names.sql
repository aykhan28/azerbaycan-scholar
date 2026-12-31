-- Adds the name to show for an author. name_raw keeps the text of the source, which sometimes
-- joins several people; name_split marks authors taken out of such a text.
ALTER TABLE work_authors ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE work_authors ADD COLUMN name_split INTEGER NOT NULL DEFAULT 0
  CHECK (name_split IN (0, 1));
UPDATE work_authors SET name = name_raw;
