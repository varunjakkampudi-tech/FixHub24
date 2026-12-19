-- Customer favourites: a signed-in customer can bookmark verified merchant
-- profiles and catalogue services. Two tables (rather than one polymorphic
-- table) so each target keeps a real foreign key, following the existing
-- merchant_service / customer_address shapes.
--
-- A favourite is only a bookmark, never history: rows cascade away with the
-- customer, the merchant profile, or the catalogue service instead of
-- blocking deletion the way bookings and reviews do. Eligibility (merchant
-- currently verified, service currently active) is enforced by the API at
-- insert time; a merchant suspended later keeps the bookmark so the customer
-- can see and remove it, it just stops being publicly listed.

CREATE TABLE customer_favourite_merchant (
  customer_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE CASCADE,
  merchant_id uuid NOT NULL REFERENCES merchant_profile(subject_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (customer_id, merchant_id),
  CHECK (customer_id <> merchant_id)
);

-- Own-list reads page newest first; the primary key alone cannot serve the
-- created_at ordering. The reverse index serves cascade deletes and any
-- per-merchant favourite count without scanning the table.
CREATE INDEX customer_favourite_merchant_owner_idx
  ON customer_favourite_merchant (customer_id, created_at DESC, merchant_id);
CREATE INDEX customer_favourite_merchant_merchant_idx
  ON customer_favourite_merchant (merchant_id, customer_id);

CREATE TABLE customer_favourite_service (
  customer_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES service_catalog(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (customer_id, service_id)
);

CREATE INDEX customer_favourite_service_owner_idx
  ON customer_favourite_service (customer_id, created_at DESC, service_id);
CREATE INDEX customer_favourite_service_service_idx
  ON customer_favourite_service (service_id, customer_id);
