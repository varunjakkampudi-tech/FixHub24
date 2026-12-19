-- Merchant slot capacity (dispatch eligibility): each merchant caps how many
-- bookings they can hold at once and how many they take per service day, so
-- dispatch stops offering new requests to a merchant who is already full
-- instead of relying on them to decline.
--
-- Defaults suit a single-operator local business: up to 3 active assigned
-- bookings (accepted / scheduled / in progress) at a time and up to 10
-- bookings per day. Merchants can raise or lower both from their own
-- capacity settings; the daily cap is never below the concurrent cap, which
-- would make the concurrent setting unreachable and confusing.
--
-- Counting uses the existing service_booking_merchant_status_idx
-- (merchant_id, status, scheduled_at), so no new index is needed.

ALTER TABLE merchant_profile
  ADD COLUMN max_concurrent_bookings integer NOT NULL DEFAULT 3
    CHECK (max_concurrent_bookings BETWEEN 1 AND 50),
  ADD COLUMN max_daily_bookings integer NOT NULL DEFAULT 10
    CHECK (max_daily_bookings BETWEEN 1 AND 200),
  ADD CONSTRAINT merchant_profile_capacity_order_check
    CHECK (max_daily_bookings >= max_concurrent_bookings);
