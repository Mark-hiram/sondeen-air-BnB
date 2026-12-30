-- Migration 0001: Enforce no overlapping active bookings or blocked dates per unit.
-- Pre-flight check: inspect any existing overlapping bookings before applying:
--   SELECT b1.id, b1.reference, b2.id, b2.reference, b1.unit_id,
--          b1.check_in, b1.check_out, b2.check_in, b2.check_out
--   FROM bookings b1
--   JOIN bookings b2
--     ON b1.unit_id = b2.unit_id
--    AND b1.id < b2.id
--    AND b1.status IN ('pending_payment', 'confirmed', 'checked_in')
--    AND b2.status IN ('pending_payment', 'confirmed', 'checked_in')
--    AND daterange(b1.check_in, b1.check_out, '[)') && daterange(b2.check_in, b2.check_out, '[)');

CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_valid_dates'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_valid_dates CHECK (check_out > check_in);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'blocked_dates_valid_dates'
  ) THEN
    ALTER TABLE blocked_dates
      ADD CONSTRAINT blocked_dates_valid_dates CHECK (end_date > start_date);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_no_double_booking'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_no_double_booking
      EXCLUDE USING gist (
        unit_id WITH =,
        daterange(check_in, check_out, '[)') WITH &&
      )
      WHERE (status IN ('pending_payment', 'confirmed', 'checked_in'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'blocked_dates_no_overlap'
  ) THEN
    ALTER TABLE blocked_dates
      ADD CONSTRAINT blocked_dates_no_overlap
      EXCLUDE USING gist (
        unit_id WITH =,
        daterange(start_date, end_date, '[)') WITH &&
      );
  END IF;
END $$;
