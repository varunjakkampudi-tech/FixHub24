-- Booking lifecycle completion: cancellation/reschedule/no-show records,
-- technician assignment, merchant quote history, disputes, cash-on-completion
-- payment confirmation, and invoice records. Online payments stay post-launch;
-- tax is recorded as not_configured until a legal entity/GST decision exists.

ALTER TABLE service_booking
  ADD COLUMN technician_id uuid REFERENCES technician_profile(id) ON DELETE RESTRICT,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancelled_by uuid REFERENCES identity_subject(id) ON DELETE RESTRICT,
  ADD COLUMN cancellation_reason text NOT NULL DEFAULT '' CHECK (length(cancellation_reason) <= 500),
  ADD COLUMN reschedule_count integer NOT NULL DEFAULT 0 CHECK (reschedule_count BETWEEN 0 AND 20),
  ADD COLUMN dispatch_round integer NOT NULL DEFAULT 1 CHECK (dispatch_round BETWEEN 1 AND 10),
  ADD COLUMN dispatch_exhausted_at timestamptz,
  ADD COLUMN no_show_reported_at timestamptz,
  ADD COLUMN no_show_reported_by uuid REFERENCES identity_subject(id) ON DELETE RESTRICT,
  ADD COLUMN completed_at timestamptz,
  ADD CONSTRAINT service_booking_cancellation_pair CHECK (
    (cancelled_at IS NULL AND cancelled_by IS NULL)
    OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL)
  ),
  ADD CONSTRAINT service_booking_no_show_pair CHECK (
    (no_show_reported_at IS NULL AND no_show_reported_by IS NULL)
    OR (no_show_reported_at IS NOT NULL AND no_show_reported_by IS NOT NULL)
  );

CREATE INDEX service_booking_offered_dispatch_idx
  ON service_booking (created_at)
  WHERE status = 'offered' AND merchant_id IS NULL;
CREATE INDEX service_booking_technician_idx
  ON service_booking (technician_id, status, scheduled_at)
  WHERE technician_id IS NOT NULL;
CREATE INDEX booking_offer_expiry_idx
  ON booking_offer (expires_at)
  WHERE status = 'pending';

CREATE TABLE booking_quote (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES service_booking(id) ON DELETE RESTRICT,
  merchant_id uuid NOT NULL REFERENCES merchant_profile(subject_id) ON DELETE RESTRICT,
  visit_price_paise integer NOT NULL CHECK (visit_price_paise BETWEEN 0 AND 100000000),
  labor_estimate_paise integer NOT NULL CHECK (labor_estimate_paise BETWEEN 0 AND 100000000),
  parts_estimate_paise integer CHECK (parts_estimate_paise BETWEEN 0 AND 100000000),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'superseded')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (visit_price_paise + labor_estimate_paise + COALESCE(parts_estimate_paise, 0) <= 200000000)
);

CREATE INDEX booking_quote_booking_idx ON booking_quote (booking_id, created_at DESC);

CREATE TABLE booking_dispute (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES service_booking(id) ON DELETE RESTRICT,
  raised_by uuid NOT NULL REFERENCES identity_subject(id) ON DELETE RESTRICT,
  raised_by_role text NOT NULL CHECK (raised_by_role IN ('customer', 'merchant')),
  category text NOT NULL CHECK (category IN ('service_quality', 'price', 'no_show', 'damage', 'behaviour', 'other')),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 10 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'rejected')),
  previous_booking_status text NOT NULL CHECK (previous_booking_status IN ('requested', 'offered', 'accepted', 'scheduled', 'in_progress', 'completed', 'cancelled', 'disputed')),
  resolution text NOT NULL DEFAULT '' CHECK (length(resolution) <= 2000),
  resolved_by uuid REFERENCES identity_subject(id) ON DELETE RESTRICT,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((status IN ('resolved', 'rejected')) = (resolved_at IS NOT NULL)),
  CHECK ((resolved_at IS NULL) = (resolved_by IS NULL))
);

CREATE UNIQUE INDEX booking_dispute_one_open_idx
  ON booking_dispute (booking_id)
  WHERE status IN ('open', 'in_review');
CREATE INDEX booking_dispute_queue_idx
  ON booking_dispute (created_at DESC, id DESC)
  WHERE status IN ('open', 'in_review');
CREATE INDEX booking_dispute_raiser_idx ON booking_dispute (raised_by, created_at DESC);

CREATE TABLE booking_payment (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL UNIQUE REFERENCES service_booking(id) ON DELETE RESTRICT,
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 0 AND 200000000),
  method text NOT NULL DEFAULT 'cash' CHECK (method = 'cash'),
  status text NOT NULL DEFAULT 'customer_confirmed' CHECK (status IN ('customer_confirmed', 'confirmed', 'disputed')),
  customer_confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  merchant_confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (status <> 'confirmed' OR merchant_confirmed_at IS NOT NULL)
);

CREATE SEQUENCE booking_invoice_number_seq START WITH 1;

CREATE TABLE booking_invoice (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL UNIQUE REFERENCES service_booking(id) ON DELETE RESTRICT,
  invoice_number text NOT NULL UNIQUE CHECK (invoice_number ~ '^INV-[0-9]{4}-[0-9]{6,}$'),
  visit_price_paise integer NOT NULL CHECK (visit_price_paise BETWEEN 0 AND 100000000),
  labor_estimate_paise integer NOT NULL CHECK (labor_estimate_paise BETWEEN 0 AND 100000000),
  parts_estimate_paise integer CHECK (parts_estimate_paise BETWEEN 0 AND 100000000),
  total_paise integer NOT NULL CHECK (total_paise BETWEEN 0 AND 200000000),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  tax_status text NOT NULL DEFAULT 'not_configured' CHECK (tax_status = 'not_configured'),
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
