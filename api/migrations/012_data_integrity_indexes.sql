-- Phase 8B data-integrity/performance audit: indexes for filter/join paths
-- that exist in api/*.ts but had no leading-column index (see
-- docs/engineering/data-integrity-audit.md). Index-only change; no data,
-- constraint, or column changes. The migration runner applies migrations in
-- one transaction, so these are plain CREATE INDEX (not CONCURRENTLY);
-- pre-launch tables are small, and staging must confirm lock time before
-- this runs against any populated database.

-- Dispatch/pricing/booking eligibility joins merchant_service by service:
-- ms.service_id = $1 AND ms.active = true (api/dispatch.ts,
-- api/marketplace.ts). The (merchant_id, service_id) primary key cannot
-- serve a service-first lookup.
CREATE INDEX merchant_service_service_active_idx
  ON merchant_service (service_id, merchant_id)
  WHERE active = true;

-- Merchant analytics counts/averages reviews per merchant
-- (api/merchant.ts); booking_review only had the booking_id unique index.
CREATE INDEX booking_review_merchant_idx
  ON booking_review (merchant_id)
  INCLUDE (rating);

-- Address soft-delete checks whether any booking references the address
-- (api/customer.ts EXISTS on service_booking.address_id), and the
-- ON DELETE RESTRICT foreign key needs the same lookup.
CREATE INDEX service_booking_address_idx
  ON service_booking (address_id);

-- Last-admin guard counts roles by role alone (api/onboarding.ts);
-- the (subject_id, role) primary key cannot serve a role-first lookup.
CREATE INDEX identity_role_role_idx
  ON identity_role (role, subject_id);

-- "My disputes" joins booking_dispute to the caller's bookings
-- (api/lifecycle.ts). The existing unique index is partial (open disputes
-- only), so resolved/rejected disputes had no booking_id index; this also
-- covers the ON DELETE RESTRICT foreign key.
CREATE INDEX booking_dispute_booking_idx
  ON booking_dispute (booking_id, created_at DESC);
