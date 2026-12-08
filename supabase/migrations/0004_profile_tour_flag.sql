-- Persist first-time guided tour completion flag on user profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tour_completed BOOLEAN NOT NULL DEFAULT false;
