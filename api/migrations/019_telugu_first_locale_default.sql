-- Telugu-first first run: new profiles start in Telugu, matching the web
-- client's no-preference default. Existing rows keep their stored locale;
-- only the column default for future inserts changes.
ALTER TABLE identity_subject
  ALTER COLUMN locale SET DEFAULT 'te-IN';
