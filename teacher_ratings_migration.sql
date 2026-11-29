-- Migration: Add rating and remarks columns to teacher_profiles table
-- Run this in Supabase Dashboard -> SQL Editor (Optional but recommended)
-- The Al-Ihsan LMS API automatically synchronizes evaluation data via auth user_metadata
-- and persists to this table whenever columns are present.

ALTER TABLE IF EXISTS public.teacher_profiles
  ADD COLUMN IF NOT EXISTS rating numeric DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS remarks text DEFAULT NULL;

-- Index for fast sorting / filtering if needed
CREATE INDEX IF NOT EXISTS idx_teacher_profiles_rating ON public.teacher_profiles (rating);
