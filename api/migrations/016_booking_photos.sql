-- Booking issue photos (migration 016): a booking participant (the customer,
-- the assigned merchant, or the assigned technician's linked identity) can
-- attach photos of the issue to a booking so the other participants can see
-- what needs fixing before the visit.
--
-- Only metadata lives in PostgreSQL. The image bytes live in photo storage
-- (see api/photos.ts: a local directory named by FIXHUB24_PHOTO_STORAGE_DIR
-- today, object storage later behind the same interface) under a server-
-- generated storage_key of the form <booking_id>/<photo_id>.<ext>. The
-- client-supplied file name is kept only as a display label, never as a
-- path, so it cannot influence where bytes are written.
--
-- Type and size limits are enforced by the API from the actual bytes (magic
-- bytes, not the declared type) and mirrored here as CHECKs so no other
-- writer can store a row the API would have rejected. The per-booking count
-- limit is enforced by the API inside the upload transaction (it locks the
-- booking row), because a CHECK cannot count sibling rows.
--
-- Rows cascade away with the booking: a photo has no meaning without it.
-- The uploader is RESTRICT, like bookings and reviews, so deleting an
-- identity cannot silently erase evidence another participant may rely on.
-- Deleting a row (API delete, booking cascade, retention) does not delete
-- the stored file by itself; the API removes the file on explicit delete,
-- and any cascade/retention path must sweep orphaned storage keys.

CREATE TABLE booking_photo (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES service_booking(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES identity_subject(id) ON DELETE RESTRICT,
  storage_key text NOT NULL UNIQUE
    CHECK (storage_key ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  content_type text NOT NULL
    CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 5242880),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  original_filename text
    CHECK (original_filename IS NULL OR length(btrim(original_filename)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The stored extension and the recorded type must agree.
  CHECK (
    (content_type = 'image/jpeg' AND storage_key LIKE '%.jpg')
    OR (content_type = 'image/png' AND storage_key LIKE '%.png')
    OR (content_type = 'image/webp' AND storage_key LIKE '%.webp')
  )
);

-- Participant list reads page oldest first (issue photos in the order they
-- were added); the uploader index serves own-photo checks and account-data
-- exports without scanning the table.
CREATE INDEX booking_photo_booking_idx
  ON booking_photo (booking_id, created_at, id);
CREATE INDEX booking_photo_uploader_idx
  ON booking_photo (uploaded_by, created_at DESC, id);
