-- Expands body tracking so athletes can log a full set of measurements, not just
-- weight / body fat / chest / waist / arm / thigh. All circumferences are stored
-- in centimetres; body weight stays in kilograms (canonical units).
--
-- The /api/body route degrades gracefully if this migration hasn't run yet (it
-- drops unknown columns and retries), but run this once in the Supabase SQL
-- editor to persist the full measurement set.

ALTER TABLE body_measurements
  ADD COLUMN IF NOT EXISTS neck_cm      numeric,
  ADD COLUMN IF NOT EXISTS shoulders_cm numeric,
  ADD COLUMN IF NOT EXISTS belly_cm     numeric,
  ADD COLUMN IF NOT EXISTS hips_cm      numeric,
  ADD COLUMN IF NOT EXISTS bicep_cm     numeric,
  ADD COLUMN IF NOT EXISTS forearm_cm   numeric,
  ADD COLUMN IF NOT EXISTS wrist_cm     numeric,
  ADD COLUMN IF NOT EXISTS calf_cm      numeric;

-- Height is recorded once and lives on the profile (set during onboarding).
-- This just ensures the column exists for older projects.
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS height_cm numeric;
