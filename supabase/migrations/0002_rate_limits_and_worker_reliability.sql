-- SiteIQ Migration 0002: Distributed Rate Limiting, Worker Reliability Leases, Composite Indexes & Storage Security

-- 1. Distributed Rate Limiting Table (cross-serverless safe when Upstash Redis is absent)
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  count INTEGER NOT NULL DEFAULT 1
);

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key TEXT,
  p_max INTEGER,
  p_window_ms INTEGER
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, retry_after_seconds INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_window_interval INTERVAL := (p_window_ms || ' milliseconds')::interval;
  v_row rate_limits%ROWTYPE;
  v_retry INTEGER;
BEGIN
  INSERT INTO rate_limits (key, window_start, count)
  VALUES (p_key, v_now, 1)
  ON CONFLICT (key) DO UPDATE
    SET
      count = CASE
        WHEN rate_limits.window_start + v_window_interval <= v_now THEN 1
        ELSE rate_limits.count + 1
      END,
      window_start = CASE
        WHEN rate_limits.window_start + v_window_interval <= v_now THEN v_now
        ELSE rate_limits.window_start
      END
  RETURNING * INTO v_row;

  IF v_row.count > p_max THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_row.window_start + v_window_interval) - v_now)))::INTEGER);
    RETURN QUERY SELECT FALSE, 0, v_retry;
  ELSE
    RETURN QUERY SELECT TRUE, GREATEST(0, p_max - v_row.count), 0;
  END IF;
END;
$$;

-- 2. Worker Reliability & Lease Columns on test_runs and website_snapshots
ALTER TABLE test_runs
  ADD COLUMN IF NOT EXISTS worker_id TEXT,
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_retries INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS timeout_ms INTEGER NOT NULL DEFAULT 120000,
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;

ALTER TABLE website_snapshots
  ADD COLUMN IF NOT EXISTS worker_id TEXT,
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;

-- Atomic job claiming with FOR UPDATE SKIP LOCKED for multi-worker concurrency
CREATE OR REPLACE FUNCTION public.claim_next_test_run(
  p_worker_id TEXT,
  p_lease_seconds INTEGER DEFAULT 60
)
RETURNS SETOF test_runs
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT id INTO v_id
  FROM test_runs
  WHERE status = 'queued'
  ORDER BY created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF v_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE test_runs
  SET
    status = 'running',
    worker_id = p_worker_id,
    attempt_count = attempt_count + 1,
    current_action = 'Initializing isolated browser session',
    started_at = COALESCE(started_at, clock_timestamp()),
    lease_expires_at = clock_timestamp() + (p_lease_seconds || ' seconds')::interval
  WHERE id = v_id
  RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_next_snapshot(
  p_worker_id TEXT,
  p_lease_seconds INTEGER DEFAULT 60
)
RETURNS SETOF website_snapshots
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT id INTO v_id
  FROM website_snapshots
  WHERE status = 'queued' AND worker_id IS NULL
  ORDER BY captured_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF v_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE website_snapshots
  SET
    worker_id = p_worker_id,
    attempt_count = attempt_count + 1,
    lease_expires_at = clock_timestamp() + (p_lease_seconds || ' seconds')::interval,
    title = 'Capturing snapshot...'
  WHERE id = v_id
  RETURNING *;
END;
$$;

-- 3. Composite Indexes for Batch Queries & History Filtering
CREATE INDEX IF NOT EXISTS idx_findings_workspace_status_created
  ON findings(workspace_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_test_runs_website_status_created
  ON test_runs(workspace_id, website_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_test_runs_lease
  ON test_runs(status, lease_expires_at);

CREATE INDEX IF NOT EXISTS idx_screenshots_workspace_run
  ON screenshots(workspace_id, run_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_test_cases_suite_order
  ON test_cases(workspace_id, suite_id, order_index ASC);

-- 4. Private Storage Bucket & Workspace-Scoped RLS Policies
INSERT INTO storage.buckets (id, name, public)
VALUES ('siteiq-artifacts', 'siteiq-artifacts', FALSE)
ON CONFLICT (id) DO UPDATE SET public = FALSE;

DROP POLICY IF EXISTS siteiq_artifacts_member_select ON storage.objects;
CREATE POLICY siteiq_artifacts_member_select
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'siteiq-artifacts'
    AND (storage.foldername(name))[1] IS NOT NULL
    AND public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );
