-- Privacy legal holds and erasure provenance for the retention/erasure
-- executor (api/retention.ts, docs/runbooks/retention-erasure.md).
--
-- A legal hold is an operator/legal instruction that a subject's records
-- must be preserved. The executor skips held subjects entirely and leaves
-- their privacy request open. Holds are placed/released only by a deliberate
-- operator action recorded here (reason code + actor); there is no API for
-- this yet, and placing a hold is a legal decision, not a code decision.
-- reason_code is a short machine-readable code, never free-text case detail.

CREATE TABLE privacy_legal_hold (
  id uuid PRIMARY KEY,
  subject_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE RESTRICT,
  reason_code text NOT NULL CHECK (reason_code ~ '^[a-z0-9][a-z0-9_-]{2,63}$'),
  placed_by uuid REFERENCES identity_subject(id) ON DELETE RESTRICT,
  placed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  released_by uuid REFERENCES identity_subject(id) ON DELETE RESTRICT,
  released_at timestamptz,
  CHECK ((released_at IS NULL) = (released_by IS NULL)),
  CHECK (released_at IS NULL OR released_at >= placed_at)
);

CREATE INDEX privacy_legal_hold_active_subject_idx
  ON privacy_legal_hold (subject_id)
  WHERE released_at IS NULL;

-- Which approved policy version an erasure was executed under. Set only by
-- the executor when it completes a request; NULL for requests that have not
-- been executed (including every request predating this migration).
ALTER TABLE privacy_request
  ADD COLUMN policy_version text
    CHECK (policy_version IS NULL OR policy_version ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$');

CREATE INDEX privacy_request_open_queue_idx
  ON privacy_request (requested_at, id)
  WHERE kind = 'account_deletion' AND status IN ('requested', 'under_review');
