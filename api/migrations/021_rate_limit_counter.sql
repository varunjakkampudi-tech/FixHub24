-- Shared rate-limit counters (api/rate-limit-store.ts). One row per
-- limiter bucket + SHA-256 digest of the limiter key; raw IPs, email
-- hashes and subject ids are never stored. Rows expire with their
-- window and are deleted opportunistically by the store.
CREATE TABLE rate_limit_counter (
  bucket text NOT NULL,
  key_hash text NOT NULL,
  hits integer NOT NULL CHECK (hits >= 0),
  reset_at timestamptz NOT NULL,
  PRIMARY KEY (bucket, key_hash)
);

CREATE INDEX rate_limit_counter_reset_at_idx
  ON rate_limit_counter (bucket, reset_at);
