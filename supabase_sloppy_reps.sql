-- Adds a per-set "sloppy reps" counter: reps that were completed but NOT in
-- perfect form (grinders, body English, partials). These count toward the set's
-- rep total but generate extra systemic/joint fatigue, so they feed the recovery
-- model (see app/api/workouts/[id]/complete/route.ts).
--
-- Run this once in the Supabase SQL editor before deploying the sloppy-reps feature.

ALTER TABLE workout_sets
  ADD COLUMN IF NOT EXISTS sloppy_reps integer NOT NULL DEFAULT 0;
