-- In-app booking chat: text messages scoped to one booking, exchanged only
-- between that booking's customer and its assigned merchant / assigned
-- technician. Participant membership is derived from service_booking at
-- request time (customer_id, merchant_id, technician_profile.subject_id),
-- never stored on the message beyond the sender, so a reassigned technician
-- or a merchant removed from the booking loses access immediately.
--
-- Messages are booking history (like disputes and reviews), so the booking
-- and sender foreign keys RESTRICT deletion instead of cascading the record
-- away. Read state is per participant, not a single read_at on the message:
-- a booking can have three participants, and the merchant reading a message
-- must not clear the technician's unread count (or vice versa).

CREATE TABLE booking_chat_message (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES service_booking(id) ON DELETE RESTRICT,
  sender_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE RESTRICT,
  sender_role text NOT NULL CHECK (sender_role IN ('customer', 'merchant', 'technician')),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Thread reads page oldest first; unread counts scan the same range.
CREATE INDEX booking_chat_message_booking_idx
  ON booking_chat_message (booking_id, created_at, id);
CREATE INDEX booking_chat_message_sender_idx
  ON booking_chat_message (sender_id, created_at DESC);

-- One row per participant who has opened the thread. Unread for a
-- participant is messages from anyone else created after last_read_at
-- (all of them, when no row exists yet). Rows cascade with the booking or
-- the identity: read state is not history worth blocking deletion for.
CREATE TABLE booking_chat_read (
  booking_id uuid NOT NULL REFERENCES service_booking(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (booking_id, subject_id)
);
