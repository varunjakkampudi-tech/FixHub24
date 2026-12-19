-- Merchant onboarding applications, technician model, and the audit log.
-- Roles other than customer are granted only through admin review of an
-- application or an explicit admin role action; nothing here self-verifies.

CREATE TABLE merchant_application (
  id uuid PRIMARY KEY,
  subject_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE RESTRICT,
  business_name text NOT NULL CHECK (length(btrim(business_name)) BETWEEN 2 AND 120),
  contact_phone text CHECK (contact_phone IS NULL OR contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  service_categories text[] NOT NULL CHECK (
    cardinality(service_categories) BETWEEN 1 AND 4
    AND service_categories <@ ARRAY['electrician', 'plumbing', 'ac', 'appliance']::text[]
  ),
  locality text NOT NULL CHECK (length(btrim(locality)) BETWEEN 2 AND 120),
  latitude numeric(9,6),
  longitude numeric(9,6),
  service_radius_km numeric(5,2) NOT NULL DEFAULT 5 CHECK (service_radius_km BETWEEN 0.5 AND 100),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  review_note text NOT NULL DEFAULT '' CHECK (length(review_note) <= 2000),
  reviewed_by uuid REFERENCES identity_subject(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)),
  CHECK ((status IN ('approved', 'rejected')) = (reviewed_at IS NOT NULL)),
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL))
);

CREATE UNIQUE INDEX merchant_application_one_pending_idx
  ON merchant_application (subject_id)
  WHERE status = 'pending';
CREATE INDEX merchant_application_queue_idx
  ON merchant_application (created_at DESC, id DESC)
  WHERE status = 'pending';

ALTER TABLE merchant_profile
  ADD COLUMN application_id uuid REFERENCES merchant_application(id) ON DELETE RESTRICT,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp();

ALTER TABLE identity_role
  ADD COLUMN granted_by uuid REFERENCES identity_subject(id) ON DELETE RESTRICT;

CREATE TABLE technician_profile (
  id uuid PRIMARY KEY,
  merchant_id uuid NOT NULL REFERENCES merchant_profile(subject_id) ON DELETE RESTRICT,
  subject_id uuid UNIQUE REFERENCES identity_subject(id) ON DELETE RESTRICT,
  invited_email_normalized text CHECK (
    invited_email_normalized IS NULL
    OR (invited_email_normalized = lower(btrim(invited_email_normalized))
        AND length(invited_email_normalized) BETWEEN 3 AND 254)
  ),
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 2 AND 80),
  phone_e164 text CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  service_categories text[] NOT NULL DEFAULT '{}' CHECK (
    service_categories <@ ARRAY['electrician', 'plumbing', 'ac', 'appliance']::text[]
  ),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX technician_profile_merchant_idx
  ON technician_profile (merchant_id, active, created_at DESC);
CREATE UNIQUE INDEX technician_profile_merchant_invite_idx
  ON technician_profile (merchant_id, invited_email_normalized)
  WHERE invited_email_normalized IS NOT NULL AND subject_id IS NULL;
CREATE INDEX technician_profile_invite_lookup_idx
  ON technician_profile (invited_email_normalized)
  WHERE subject_id IS NULL AND invited_email_normalized IS NOT NULL;

CREATE TABLE audit_log (
  id uuid PRIMARY KEY,
  actor_id uuid REFERENCES identity_subject(id) ON DELETE RESTRICT,
  actor_role text NOT NULL CHECK (actor_role IN ('customer', 'merchant', 'technician', 'support', 'admin', 'system')),
  action text NOT NULL CHECK (length(action) BETWEEN 3 AND 80),
  entity_type text NOT NULL CHECK (length(entity_type) BETWEEN 3 AND 60),
  entity_id uuid NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(metadata) <= 4096),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id, created_at DESC);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_id, created_at DESC);
CREATE INDEX audit_log_created_idx ON audit_log (created_at DESC, id DESC);
