-- English-default first run: new profiles start in English (en-IN),
-- matching the web client's no-preference default; Telugu stays one tap
-- away via the language toggle. Existing rows keep their stored locale;
-- only the column default for future inserts changes. Supersedes the
-- default set by 019_telugu_first_locale_default.sql.
ALTER TABLE identity_subject
  ALTER COLUMN locale SET DEFAULT 'en-IN';
