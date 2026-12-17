-- Customer account completion and per-user notification inbox.
-- Locale is constrained to the two shipped UI locales. Addresses are
-- soft-deleted so historical/active bookings keep their address row.
-- The inbox is separate from transactional_outbox: the outbox drives
-- provider delivery, the inbox is the signed-in user's own record.

ALTER TABLE identity_subject
  ADD COLUMN locale text NOT NULL DEFAULT 'en-IN' CHECK (locale IN ('en-IN', 'te-IN'));

ALTER TABLE customer_address
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN deleted_at timestamptz;

CREATE INDEX customer_address_owner_active_idx
  ON customer_address (customer_id, created_at DESC)
  WHERE deleted_at IS NULL;

ALTER TABLE service_booking
  ADD COLUMN technician_accepted_at timestamptz;

CREATE TABLE user_notification (
  id uuid PRIMARY KEY,
  subject_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (length(event_type) BETWEEN 3 AND 80),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 1000),
  booking_id uuid REFERENCES service_booking(id) ON DELETE SET NULL,
  dedupe_key text CHECK (dedupe_key IS NULL OR length(dedupe_key) BETWEEN 1 AND 256),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE UNIQUE INDEX user_notification_dedupe_idx
  ON user_notification (subject_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;
CREATE INDEX user_notification_inbox_idx
  ON user_notification (subject_id, created_at DESC, id DESC);
CREATE INDEX user_notification_unread_idx
  ON user_notification (subject_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE TABLE notification_preference (
  subject_id uuid PRIMARY KEY REFERENCES identity_subject(id) ON DELETE CASCADE,
  email_enabled boolean NOT NULL DEFAULT true,
  whatsapp_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
