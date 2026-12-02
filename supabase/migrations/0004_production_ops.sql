-- =============================================================================
-- TrayTrack: Production Operations & Durability Migration (0004)
-- Additive-only migration for shared PostgreSQL rate limiting and durable AI jobs
-- =============================================================================

-- 1. Shared distributed rate-limit buckets (for serverless production instances)
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  request_count INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- Atomic fixed-window rate-limit check scoped per restaurant & user
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_bucket_key TEXT,
  p_limit INTEGER,
  p_window_ms INTEGER DEFAULT 60000
)
RETURNS TABLE (
  allowed BOOLEAN,
  remaining INTEGER,
  reset_ms INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_now TIMESTAMPTZ := clock_timestamp();
  v_window INTERVAL := make_interval(secs => GREATEST(1, p_window_ms) / 1000.0);
  v_row public.rate_limit_buckets;
BEGIN
  IF v_uid IS NULL AND v_role <> 'service_role' THEN
    RAISE EXCEPTION 'Authentication required for rate limit check';
  END IF;

  IF v_uid IS NOT NULL AND v_role <> 'service_role' THEN
    IF position(':user:' || v_uid::text IN p_bucket_key) = 0 THEN
      RAISE EXCEPTION 'Rate-limit bucket key must be scoped to authenticated user';
    END IF;
  END IF;

  INSERT INTO public.rate_limit_buckets (bucket_key, window_started_at, request_count, updated_at)
  VALUES (p_bucket_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    window_started_at = CASE
      WHEN public.rate_limit_buckets.window_started_at + v_window <= v_now THEN v_now
      ELSE public.rate_limit_buckets.window_started_at
    END,
    request_count = CASE
      WHEN public.rate_limit_buckets.window_started_at + v_window <= v_now THEN 1
      ELSE LEAST(p_limit + 1, public.rate_limit_buckets.request_count + 1)
    END,
    updated_at = v_now
  RETURNING * INTO v_row;

  allowed := v_row.request_count <= p_limit;
  remaining := GREATEST(0, p_limit - v_row.request_count);
  reset_ms := GREATEST(
    0,
    FLOOR(EXTRACT(EPOCH FROM ((v_row.window_started_at + v_window) - v_now)) * 1000)::INTEGER
  );
  RETURN NEXT;
END;
$$;

-- 2. Durable idempotency & retry metadata on ai_analysis_jobs
ALTER TABLE public.ai_analysis_jobs
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_jobs_idempotency
  ON public.ai_analysis_jobs (restaurant_id, job_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 3. Durable Python FastAPI ML background job store (survives restarts & serverless cold starts)
CREATE TABLE IF NOT EXISTS public.python_ml_jobs (
  job_id UUID PRIMARY KEY,
  job_type TEXT NOT NULL,
  restaurant_id UUID REFERENCES public.restaurants(id) ON DELETE CASCADE,
  idempotency_key TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  result_payload JSONB,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

ALTER TABLE public.python_ml_jobs ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS idx_python_ml_jobs_idempotency
  ON public.python_ml_jobs (job_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_python_ml_jobs_status
  ON public.python_ml_jobs (status, created_at DESC);
