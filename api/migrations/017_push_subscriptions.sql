-- Web Push subscriptions (RFC 8030/8291/8292): one row per browser/device
-- push subscription owned by a signed-in subject of any role (customer,
-- merchant, technician, support, admin), so booking updates can reach the
-- person who must act on them. The endpoint URL is a capability issued by
-- the browser's push service: it is stored once, looked up by its SHA-256
-- hash (computed by the API, so no pgcrypto dependency), and never exposed
-- in list responses or audit metadata. p256dh/auth_secret are the
-- subscription's payload-encryption keys; they are useless without the
-- endpoint and are deleted with the row.
--
-- Rows cascade away with the identity: a deleted account must not keep
-- receiving pushes. A subscription the push service reports as gone
-- (HTTP 404/410) is pruned by the dispatcher at send time. Eligibility
-- (active identity, endpoint/key validation, per-subject cap) is enforced
-- by the API at subscribe time; the checks below are defence in depth.
--
-- Push stays disabled until VAPID keys are configured in the environment;
-- this table existing does not enable sending.

CREATE TABLE push_subscription (
  id uuid PRIMARY KEY,
  subject_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  endpoint_hash bytea NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth_secret text NOT NULL,
  expiration_time timestamptz,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_success_at timestamptz,
  last_failure_at timestamptz,
  failure_count integer NOT NULL DEFAULT 0,
  CHECK (endpoint LIKE 'https://%'),
  CHECK (length(endpoint) BETWEEN 12 AND 2048),
  CHECK (octet_length(endpoint_hash) = 32),
  -- base64url of a 65-byte uncompressed P-256 point is 87 characters;
  -- base64url of a 16-64 byte auth secret is 22-86 characters.
  CHECK (length(p256dh) = 87),
  CHECK (length(auth_secret) BETWEEN 22 AND 86),
  CHECK (user_agent IS NULL OR length(user_agent) <= 256),
  CHECK (failure_count >= 0),
  CHECK (updated_at >= created_at)
);

-- Own-device list and per-subject dispatch both read by subject, newest
-- first; the unique endpoint_hash index serves subscribe upserts and
-- endpoint-based unsubscribe/pruning.
CREATE INDEX push_subscription_subject_idx
  ON push_subscription (subject_id, created_at DESC, id);
